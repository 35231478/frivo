/**
 * ANOTAÇÕES 02/12 (5) — a IMAGEM ANEXADA à anotação interna, com o Prisma real num PostgreSQL real (schema descartável
 * via `prisma db push`), as rotas de verdade e o armazenamento EM MEMÓRIA (a mesma interface do Vercel Blob). Prova:
 *  - armazenamento LIGADO: a imagem vai para fora do banco (chave da empresa, tipo "anotacao", sha256 conferido,
 *    `conteudo` vazio); DESLIGADO (ou falhou ao gravar): o data URL fica no banco e a linha fica pendente;
 *  - o tipo é decidido pelos BYTES: HTML/SVG/PDF/GIF com rótulo "image/png" → 400, e nada é enviado;
 *  - acima de 2 MB → 413; a 5ª imagem → 400 (também na corrida: três ao mesmo tempo não passam de 4, e o arquivo da
 *    que perdeu é apagado — nunca foi referenciado);
 *  - servir: os mesmos bytes, tipo pelos bytes, nosniff; chave de outra empresa na linha → 404;
 *  - tirar: a linha sai e o arquivo do armazenamento FICA (regra da Fase 1 de lib/arquivos); excluir a anotação leva
 *    as imagens (cascade);
 *  - a listagem leva só id/nome das imagens (nunca o conteúdo);
 *  - a trava: ADMIN/OPERADOR 403, sem sessão 401; o dono de OUTRA empresa e o OUTRO dono da mesma empresa → 404 em
 *    anexar, servir e tirar, sem tocar em nada.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/anotacoes-imagens-pg
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { definirArmazenamento } from "@/lib/arquivos/armazenamento";
import { armazenamentoEmMemoria, type ArmazenamentoMemoria } from "@/lib/arquivos/memoria";
import { sha256Hex } from "@/lib/arquivos/chave";
import { IMAGEM_MAX_BYTES, IMAGENS_MAX, MSG_IMAGEM_GRANDE, MSG_IMAGEM_TIPO, MSG_IMAGENS_LIMITE } from "@/lib/anotacoes/regras";
import { HTML, JPEG, PDF, PNG, SVG, WEBP } from "./arquivos-exemplo";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_anot_imagens_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const GIF = new Uint8Array([...new TextEncoder().encode("GIF89a"), 1, 0, 1, 0, 0, 0, 0]);

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const logar = (id: string, empresaId: string, role = "SUPER_ADMIN") => {
  sessao.atual = { user: { id, name: id, email: `${id}@x.com`, empresaId, role, permissoes: permissoesTotais(), tecnicoId: null } };
};
const comoDono = () => logar("uDono", "e1");

vi.setConfig({ testTimeout: 90_000 });

const NOVA = {
  tela: "/ordens/:id", rota: "/ordens/os-1", tituloTela: "OS-1001", ancora: "data-secao=materiais", ancoraIndice: 0,
  caminho: null, rotulo: "Separar", papel: "button", fx: 0.5, fy: 0.5, x: 10, y: 10, viewportW: 1440, texto: "Faltou o total",
};

async function criarAnotacao(texto = NOVA.texto): Promise<string> {
  const { POST } = await import("@/app/api/anotacoes/route");
  const res = await POST(new NextRequest("http://localhost/api/anotacoes", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...NOVA, texto }),
  }));
  expect(res.status).toBe(201);
  return (await res.json()).id;
}

async function anexar(anotacaoId: string, bytes: Uint8Array, nome = "print.png", tipo = "image/png", dims: Record<string, string> = { largura: "800", altura: "600" }) {
  const fd = new FormData();
  fd.append("arquivo", new File([new Uint8Array(bytes)], nome, { type: tipo }));
  for (const [k, v] of Object.entries(dims)) fd.append(k, v);
  const { POST } = await import("@/app/api/anotacoes/[id]/imagens/route");
  const res = await POST(new NextRequest(`http://localhost/api/anotacoes/${anotacaoId}/imagens`, { method: "POST", body: fd }), { params: Promise.resolve({ id: anotacaoId }) });
  return { status: res.status, json: await res.json() };
}

async function servir(anotacaoId: string, imagemId: string) {
  const { GET } = await import("@/app/api/anotacoes/[id]/imagens/[imagemId]/route");
  return GET(new NextRequest(`http://localhost/api/anotacoes/${anotacaoId}/imagens/${imagemId}`), { params: Promise.resolve({ id: anotacaoId, imagemId }) });
}

async function tirar(anotacaoId: string, imagemId: string) {
  const { DELETE } = await import("@/app/api/anotacoes/[id]/imagens/[imagemId]/route");
  const res = await DELETE(new NextRequest(`http://localhost/api/anotacoes/${anotacaoId}/imagens/${imagemId}`, { method: "DELETE" }), { params: Promise.resolve({ id: anotacaoId, imagemId }) });
  return { status: res.status, json: await res.json() };
}

const bytesDe = async (r: Response) => new Uint8Array(await r.arrayBuffer());

describe.skipIf(!URL_PG)("Anotações internas — imagem anexada (PostgreSQL real)", () => {
  let prisma: any;
  let mem: ArmazenamentoMemoria;
  const ligar = () => { mem = armazenamentoEmMemoria(); definirArmazenamento(mem); return mem; };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["anotacoes", "anotacoes/[id]", "anotacoes/[id]/imagens", "anotacoes/[id]/imagens/[imagemId]"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício", cnpj: "12345678000190", email: "e1@x.com" },
      { id: "e2", nome: "Frio Fictício", cnpj: "98765432000110", email: "e2@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uDono", empresaId: "e1", nome: "Dono Um", email: "dono@x.com", senha: "x", role: "SUPER_ADMIN" },
      { id: "uSocio", empresaId: "e1", nome: "Sócio Um", email: "socio@x.com", senha: "x", role: "SUPER_ADMIN" },
      { id: "uDono2", empresaId: "e2", nome: "Dono Dois", email: "dono2@x.com", senha: "x", role: "SUPER_ADMIN" },
      { id: "uAdmin", empresaId: "e1", nome: "Gestora", email: "admin@x.com", senha: "x", role: "ADMIN" },
      { id: "uOp", empresaId: "e1", nome: "Operador", email: "op@x.com", senha: "x", role: "OPERADOR" },
    ] });
  }, 180_000);

  afterEach(async () => {
    await prisma.anotacaoInterna.deleteMany({});
    definirArmazenamento(undefined);
    comoDono();
  });

  afterAll(async () => {
    definirArmazenamento(undefined);
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  describe("gravar: pelo lib/arquivos, ligado e desligado", () => {
    it("DESLIGADO: o data URL fica no banco, a linha fica pendente, e a rota serve os mesmos bytes", async () => {
      definirArmazenamento(null);
      comoDono();
      const id = await criarAnotacao();
      const r = await anexar(id, PNG, "tela.png");
      expect(r.status).toBe(201);
      expect(r.json.imagem).toMatchObject({ nome: "tela.png", largura: 800, altura: 600 });
      expect(r.json.imagem.conteudo).toBeUndefined();

      const linha = await prisma.anotacaoImagem.findUnique({ where: { id: r.json.imagem.id } });
      expect(linha).toMatchObject({ anotacaoId: id, empresaId: "e1", tipo: "image/png", tamanho: PNG.length, chaveArquivo: null, sha256: null, arquivoPendente: true });
      expect(linha.conteudo).toBe(`data:image/png;base64,${Buffer.from(PNG).toString("base64")}`);

      const res = await servir(id, r.json.imagem.id);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("image/png");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(res.headers.get("content-disposition")).toMatch(/^inline/);
      expect(await bytesDe(res)).toEqual(PNG);
    });

    it("LIGADO: vai para fora do banco — chave da empresa, tipo 'anotacao', sha256 conferido, conteúdo vazio", async () => {
      ligar();
      comoDono();
      const id = await criarAnotacao();
      const r = await anexar(id, JPEG, "foto.jpg", "image/jpeg");
      expect(r.status).toBe(201);
      const linha = await prisma.anotacaoImagem.findUnique({ where: { id: r.json.imagem.id } });
      expect(linha.conteudo).toBe("");
      expect(linha.arquivoPendente).toBe(false);
      expect(linha.chaveArquivo).toMatch(/^e1\/anotacao\/\d{4}\/\d{2}\/[0-9a-f]{32}\.jpg$/);
      expect(linha.sha256).toBe(sha256Hex(JPEG));
      expect(mem.arquivos.get(linha.chaveArquivo)?.bytes).toEqual(JPEG);

      const res = await servir(id, linha.id);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("image/jpeg");
      expect(res.headers.get("cache-control")).toMatch(/^private, max-age=\d+, immutable$/);
      expect(await bytesDe(res)).toEqual(JPEG);
    });

    it("LIGADO mas o envio falha: cai no banco (pendente), nada fica órfão no armazenamento", async () => {
      ligar().falhar.add("gravar");
      comoDono();
      const id = await criarAnotacao();
      const r = await anexar(id, WEBP, "tela.webp", "image/webp");
      expect(r.status).toBe(201);
      const linha = await prisma.anotacaoImagem.findUnique({ where: { id: r.json.imagem.id } });
      expect(linha).toMatchObject({ tipo: "image/webp", chaveArquivo: null, arquivoPendente: true });
      expect(linha.conteudo).toMatch(/^data:image\/webp;base64,/);
      expect(mem.arquivos.size).toBe(0);
    });

    it("a extensão do nome acompanha o tipo REAL (o navegador mandou PNG com nome .jpg)", async () => {
      comoDono();
      const id = await criarAnotacao();
      const r = await anexar(id, PNG, "imagem-colada.jpg", "image/jpeg");
      expect(r.status).toBe(201);
      expect(r.json.imagem.nome).toBe("imagem-colada.png");
    });

    it("dimensões absurdas não entram (ficam vazias); a imagem entra", async () => {
      comoDono();
      const id = await criarAnotacao();
      const r = await anexar(id, PNG, "a.png", "image/png", { largura: "-3", altura: "999999" });
      expect(r.status).toBe(201);
      expect(r.json.imagem).toMatchObject({ largura: null, altura: null });
    });
  });

  describe("conferido: tipo pelos bytes, tamanho e quantidade", () => {
    it.each([
      ["HTML", HTML], ["SVG", SVG], ["PDF", PDF], ["GIF", GIF],
    ])("%s com rótulo image/png e nome .png → 400, e nada é enviado nem gravado", async (_n, bytes) => {
      ligar();
      comoDono();
      const id = await criarAnotacao();
      const r = await anexar(id, bytes, "print.png", "image/png");
      expect(r.status).toBe(400);
      expect(r.json.erro).toBe(MSG_IMAGEM_TIPO);
      expect(mem.arquivos.size).toBe(0);
      expect(await prisma.anotacaoImagem.count()).toBe(0);
    });

    it("acima de 2 MB → 413, antes de enviar qualquer coisa", async () => {
      ligar();
      comoDono();
      const id = await criarAnotacao();
      const grande = new Uint8Array(IMAGEM_MAX_BYTES + 1);
      grande.set(PNG);
      const r = await anexar(id, grande, "enorme.png");
      expect(r.status).toBe(413);
      expect(r.json.erro).toBe(MSG_IMAGEM_GRANDE);
      expect(mem.arquivos.size).toBe(0);
      // no limite exato, entra
      const noLimite = new Uint8Array(IMAGEM_MAX_BYTES);
      noLimite.set(PNG);
      expect((await anexar(id, noLimite, "limite.png")).status).toBe(201);
    });

    it("sem arquivo no formulário → 400", async () => {
      comoDono();
      const id = await criarAnotacao();
      const { POST } = await import("@/app/api/anotacoes/[id]/imagens/route");
      const fd = new FormData();
      fd.append("largura", "10");
      const res = await POST(new NextRequest(`http://localhost/api/anotacoes/${id}/imagens`, { method: "POST", body: fd }), { params: Promise.resolve({ id }) });
      expect(res.status).toBe(400);
    });

    it(`até ${IMAGENS_MAX} por anotação: a ${IMAGENS_MAX + 1}ª → 400 e não sobe para o armazenamento`, async () => {
      ligar();
      comoDono();
      const id = await criarAnotacao();
      for (let i = 0; i < IMAGENS_MAX; i++) expect((await anexar(id, PNG, `p${i}.png`)).status).toBe(201);
      const r = await anexar(id, PNG, "demais.png");
      expect(r.status).toBe(400);
      expect(r.json.erro).toBe(MSG_IMAGENS_LIMITE);
      expect(mem.arquivos.size).toBe(IMAGENS_MAX);
      // o limite é POR anotação: outra anotação do mesmo dono aceita
      const outra = await criarAnotacao("Outra");
      expect((await anexar(outra, PNG)).status).toBe(201);
    });

    it("na CORRIDA (três ao mesmo tempo com duas já anexadas): só duas entram, e nada sobra sem linha no armazenamento", async () => {
      ligar();
      comoDono();
      const id = await criarAnotacao();
      for (let i = 0; i < IMAGENS_MAX - 2; i++) expect((await anexar(id, PNG, `p${i}.png`)).status).toBe(201);
      const rs = await Promise.all([1, 2, 3].map((i) => anexar(id, JPEG, `c${i}.jpg`, "image/jpeg")));
      expect(rs.map((r) => r.status).sort(), JSON.stringify(rs.map((r) => r.json))).toEqual([201, 201, 400]);
      expect(await prisma.anotacaoImagem.count({ where: { anotacaoId: id } })).toBe(IMAGENS_MAX);
      // o que sobrou no armazenamento é exatamente o que as linhas referenciam (a que perdeu ou nem subiu ou foi apagada)
      const chaves = (await prisma.anotacaoImagem.findMany({ where: { anotacaoId: id }, select: { chaveArquivo: true } })).map((l: any) => l.chaveArquivo).sort();
      expect([...mem.arquivos.keys()].sort()).toEqual(chaves);
    });

    it("a outra ganhou a vaga ENQUANTO esta subia: a conferência dentro da transação recusa (400) e apaga o arquivo enviado", async () => {
      const m = ligar();
      comoDono();
      const id = await criarAnotacao();
      for (let i = 0; i < IMAGENS_MAX - 1; i++) expect((await anexar(id, PNG, `p${i}.png`)).status).toBe(201);
      // a "outra colagem" grava a última vaga no meio do envio desta (depois da 1ª conferência, antes da transação)
      const gravar = m.gravar.bind(m);
      m.gravar = async (chave, bytes, mime, op) => {
        await prisma.anotacaoImagem.create({ data: { anotacaoId: id, empresaId: "e1", nome: "rival.jpg", tipo: "image/jpeg", tamanho: 1, conteudo: "x", arquivoPendente: true } });
        m.gravar = gravar;
        return gravar(chave, bytes, mime, op);
      };
      const r = await anexar(id, JPEG, "atrasada.jpg", "image/jpeg");
      expect(r).toMatchObject({ status: 400, json: { erro: MSG_IMAGENS_LIMITE } });
      expect(await prisma.anotacaoImagem.count({ where: { anotacaoId: id } })).toBe(IMAGENS_MAX);
      expect(m.apagadas).toHaveLength(1);
      expect(m.arquivos.has(m.apagadas[0])).toBe(false);
    });
  });

  describe("listar, servir e tirar", () => {
    it("a listagem leva só id/nome/tamanho das imagens, na ordem em que entraram — nunca o conteúdo", async () => {
      comoDono();
      const id = await criarAnotacao();
      await anexar(id, PNG, "primeira.png");
      await anexar(id, JPEG, "segunda.jpg", "image/jpeg");
      const { GET } = await import("@/app/api/anotacoes/route");
      const res = await GET(new NextRequest("http://localhost/api/anotacoes"));
      const corpo = await res.text();
      expect(corpo).not.toContain("base64");
      const [a] = JSON.parse(corpo).anotacoes;
      expect(a.imagens.map((i: any) => i.nome)).toEqual(["primeira.png", "segunda.jpg"]);
      expect(Object.keys(a.imagens[0]).sort()).toEqual(["altura", "id", "largura", "nome"]);
    });

    it("tirar: a linha sai, o arquivo do armazenamento FICA (Fase 1), e a imagem deixa de ser servida", async () => {
      ligar();
      comoDono();
      const id = await criarAnotacao();
      const r = await anexar(id, PNG);
      const { chaveArquivo } = await prisma.anotacaoImagem.findUnique({ where: { id: r.json.imagem.id } });
      expect(await tirar(id, r.json.imagem.id)).toMatchObject({ status: 200 });
      expect(await prisma.anotacaoImagem.count()).toBe(0);
      expect(mem.arquivos.has(chaveArquivo)).toBe(true);
      expect(mem.apagadas).toEqual([]);
      expect((await servir(id, r.json.imagem.id)).status).toBe(404);
      expect((await tirar(id, r.json.imagem.id)).status).toBe(404);
    });

    it("a imagem só é servida pela anotação dela (id de imagem com o id de outra anotação → 404)", async () => {
      comoDono();
      const a = await criarAnotacao("A");
      const b = await criarAnotacao("B");
      const r = await anexar(a, PNG);
      expect((await servir(b, r.json.imagem.id)).status).toBe(404);
      expect((await tirar(b, r.json.imagem.id)).status).toBe(404);
      expect(await prisma.anotacaoImagem.count()).toBe(1);
    });

    it("chave de OUTRA empresa gravada na linha nunca vira arquivo servido (404)", async () => {
      const m = ligar();
      comoDono();
      const id = await criarAnotacao();
      const r = await anexar(id, PNG);
      const alheia = `e2/anotacao/2027/04/${"a".repeat(32)}.png`;
      await m.gravar(alheia, PNG, "image/png");
      await prisma.anotacaoImagem.update({ where: { id: r.json.imagem.id }, data: { chaveArquivo: alheia } });
      expect((await servir(id, r.json.imagem.id)).status).toBe(404);
    });

    it("excluir a anotação leva as imagens (cascade)", async () => {
      comoDono();
      const id = await criarAnotacao();
      await anexar(id, PNG);
      await anexar(id, JPEG, "b.jpg", "image/jpeg");
      const { DELETE } = await import("@/app/api/anotacoes/[id]/route");
      const res = await DELETE(new NextRequest(`http://localhost/api/anotacoes/${id}`, { method: "DELETE" }), { params: Promise.resolve({ id }) });
      expect(res.status).toBe(200);
      expect(await prisma.anotacaoImagem.count()).toBe(0);
    });
  });

  describe("a trava: só o dono, e só a anotação dele, na empresa dele", () => {
    async function cenario() {
      ligar();
      comoDono();
      const id = await criarAnotacao();
      const img = (await anexar(id, PNG)).json.imagem.id as string;
      return { id, img };
    }

    it("ADMIN e OPERADOR levam 403 em anexar, servir e tirar; sem sessão, 401", async () => {
      const { id, img } = await cenario();
      for (const [usuario, role] of [["uAdmin", "ADMIN"], ["uOp", "OPERADOR"]]) {
        logar(usuario, "e1", role);
        expect((await anexar(id, PNG)).status, role).toBe(403);
        expect((await servir(id, img)).status, role).toBe(403);
        expect((await tirar(id, img)).status, role).toBe(403);
      }
      sessao.atual = null;
      expect((await anexar(id, PNG)).status).toBe(401);
      expect((await servir(id, img)).status).toBe(401);
      expect((await tirar(id, img)).status).toBe(401);
      expect(await prisma.anotacaoImagem.count()).toBe(1);
    });

    it("o dono de OUTRA empresa (SUPER_ADMIN não é chave-mestra): 404 em tudo, e nada muda", async () => {
      const { id, img } = await cenario();
      const arquivosAntes = mem.arquivos.size;
      logar("uDono2", "e2");
      expect((await anexar(id, PNG)).status).toBe(404);
      expect((await servir(id, img)).status).toBe(404);
      expect((await tirar(id, img)).status).toBe(404);
      expect(await prisma.anotacaoImagem.count({ where: { anotacaoId: id } })).toBe(1);
      expect(mem.arquivos.size).toBe(arquivosAntes);
    });

    it("o OUTRO dono da MESMA empresa: 404 em tudo (cada um vê as suas)", async () => {
      const { id, img } = await cenario();
      logar("uSocio", "e1");
      expect((await anexar(id, PNG)).status).toBe(404);
      expect((await servir(id, img)).status).toBe(404);
      expect((await tirar(id, img)).status).toBe(404);
      expect(await prisma.anotacaoImagem.count({ where: { anotacaoId: id } })).toBe(1);
    });
  });
});
