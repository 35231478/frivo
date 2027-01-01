/**
 * ARQUIVOS FORA DO BANCO (Fase 1) — as FOTOS DO CHAT (os_comentarios_fotos), no PostgreSQL real, pelas rotas reais:
 *  - armazenamento LIGADO (em memória): a foto vai para fora (conteudo vazio, chave com a empresa, sha256 confere); a
 *    miniatura fica no banco SEMPRE (o app guarda a conversa offline com ela embutida) e também ganha cópia fora;
 *  - DESLIGADO (sem token): grava como sempre e marca `arquivoPendente`;
 *  - falha no meio (gravar, ler, arquivo corrompido): cai no banco, sem arquivo órfão;
 *  - o banco falha depois do envio: os arquivos enviados são apagados (nada órfão, nenhuma linha sem arquivo);
 *  - a mesma gravação reenviada (clientId) não envia de novo;
 *  - ampliar devolve os MESMOS bytes nos dois casos; outra empresa: 404 (também a chave de outra empresa numa linha);
 *  - o escritório recebe a miniatura como ENDEREÇO (cache longo, privado); o app, embutida, como antes.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/arquivos-chat-pg
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { NextRequest } from "next/server";
import { PrismaClient } from "@prisma/client";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";
import { SEM_OS } from "@/lib/tecnico/despesas";
import { definirArmazenamento } from "@/lib/arquivos/armazenamento";
import { armazenamentoEmMemoria, type ArmazenamentoMemoria } from "@/lib/arquivos/memoria";
import { sha256Hex } from "@/lib/arquivos/chave";
import { JPEG, dataUrl } from "./arquivos-exemplo";

const URL_PG = process.env.PG_TESTE_URL;
// O mesmo valor de lib/arquivos/servidor (importá-lo aqui criaria o cliente do banco antes do esquema do teste)
const CACHE_MINIATURA_SEGUNDOS = 365 * 24 * 3600;
const CACHE_ARQUIVO_FIXO_SEGUNDOS = 30 * 24 * 3600;
const SCHEMA = `teste_arqchat_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.mock("@/lib/push/servidor", async (orig) => ({
  ...(await orig<typeof import("@/lib/push/servidor")>()),
  usuariosComAparelho: vi.fn(async () => []),
  enviarPush: vi.fn(async () => ({ enviados: 0 })),
}));

const TOTAIS = permissoesTotais();
const comoAdmin = () => { sessao.atual = { user: { id: "uA", name: "uA", email: "uA@clima.test", empresaId: "e1", role: "ADMIN", permissoes: TOTAIS, tecnicoId: null } }; };
const comoTecnico = () => { sessao.atual = { user: { id: "uT", name: "uT", email: "joao@clima.test", empresaId: "e1", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t1" } }; };
const comoOutraEmpresa = () => { sessao.atual = { user: { id: "uB", name: "uB", email: "uB@outra.test", empresaId: "e2", role: "ADMIN", permissoes: TOTAIS, tecnicoId: null } }; };
const comoTecnicoOutraEmpresa = () => { sessao.atual = { user: { id: "uT2", name: "uT2", email: "t2@outra.test", empresaId: "e2", role: "TECNICO", permissoes: PRESETS.TECNICO, tecnicoId: "t2" } }; };

async function chamar(rota: string, params: Record<string, string> = {}, qs = "", metodo = "GET", corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${qs}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, headers: res.headers, bytes: new Uint8Array(await res.arrayBuffer()) };
}
const texto = (b: Uint8Array) => new TextDecoder().decode(b);

// Uma foto e uma miniatura DIFERENTES (o tipo pelos bytes: JPEG), para conferir que cada uma vai ao seu lugar
const junta = (a: Uint8Array, b: Uint8Array) => { const o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
const FOTO = junta(JPEG, new Uint8Array(Array.from({ length: 5_000 }, (_, i) => (i * 7) % 251)));
const MINI = junta(JPEG, new TextEncoder().encode("miniatura-pequena"));
const FOTO_URL = dataUrl("image/jpeg", FOTO);
const MINI_URL = dataUrl("image/jpeg", MINI);

describe.skipIf(!URL_PG)("ARQUIVOS FORA DO BANCO — fotos do chat (PostgreSQL real)", () => {
  let prisma: PrismaClient;
  let mem: ArmazenamentoMemoria;
  const consultas: string[] = [];

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    // As consultas ficam visíveis (o teste do escritório confere que a lista não lê a miniatura do banco)
    // O tipo afirmado evita que o tsc compare o cliente inteiro: uma linha assim chegou a criar 1,9 milhão de tipos
    prisma = new PrismaClient({ datasources: { db: { url } }, log: [{ emit: "event", level: "query" }] }) as unknown as PrismaClient;
    prisma.$on("query" as never, (e: { query: string }) => { consultas.push(e.query); });
    (globalThis as any).prisma = prisma;
    expect((await import("@/lib/prisma")).prisma === prisma).toBe(true);
    expect((await import("@/lib/arquivos/servidor")).CACHE_MINIATURA_SEGUNDOS).toBe(CACHE_MINIATURA_SEGUNDOS);
    expect((await import("@/lib/arquivos/servidor")).CACHE_ARQUIVO_FIXO_SEGUNDOS).toBe(CACHE_ARQUIVO_FIXO_SEGUNDOS);

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total (fictícia)", cnpj: "12.345.678/0001-90", email: "contato@clima.test" },
      { id: "e2", nome: "Outra Empresa (fictícia)", cnpj: "98.765.432/0001-10", email: "contato@outra.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Escritório", email: "uA@clima.test", senha: "x", role: "ADMIN" },
      { id: "uT", empresaId: "e1", nome: "João Técnico", email: "joao@clima.test", senha: "x", role: "TECNICO" },
      { id: "uB", empresaId: "e2", nome: "Bruno Outra", email: "uB@outra.test", senha: "x", role: "ADMIN" },
      { id: "uT2", empresaId: "e2", nome: "Téc Outra", email: "t2@outra.test", senha: "x", role: "TECNICO" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "1", telefone: "1", email: "joao@clima.test" },
      { id: "t2", empresaId: "e2", nome: "Téc Outra", cpf: "2", telefone: "2", email: "t2@outra.test" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital Fictício", cpfCnpj: "1" } });
    await prisma.ordemServico.create({ data: { id: "os1", empresaId: "e1", numero: "OS-0001", clienteId: "c1", criadoPorId: "uA", descricao: "Manutenção" } });
    await prisma.atividadeOs.create({ data: { id: "a1", empresaId: "e1", ordemServicoId: "os1", titulo: "Corretiva", tecnicoId: "t1", status: "EM_ANDAMENTO" } });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(() => { mem = armazenamentoEmMemoria(); });
  afterEach(() => { definirArmazenamento(undefined); });

  /** O técnico manda uma foto pela fila do app (na OS ou sem OS) */
  async function fotoDoApp(clientId: string, op: { semOs?: boolean } = {}) {
    comoTecnico();
    const r = await chamar("tecnico/sync", {}, "", "POST", { operacoes: [{ id: randomUUID(), tipo: "comentario", atividadeId: op.semOs ? SEM_OS : "a1", em: new Date().toISOString(),
      dados: { clientId, texto: "foto do campo", foto: FOTO_URL, miniatura: MINI_URL } }] });
    return JSON.parse(texto(r.bytes)).resultados[0] as { ok: boolean; erro?: string };
  }
  const linha = (clientId: string) => prisma.osComentarioFoto.findFirstOrThrow({ where: { comentario: { clientId } } });

  it("LIGADO: a foto vai para fora (conteúdo vazio, chave da empresa, sha256 confere) e a miniatura fica no banco", async () => {
    definirArmazenamento(mem);
    expect((await fotoDoApp("lig-1")).ok).toBe(true);
    const f = await linha("lig-1");
    expect(f.conteudo).toBe("");
    expect(f.chaveArquivo).toMatch(/^e1\/chat\/\d{4}\/\d{2}\/[0-9a-f]{32}\.jpg$/);
    expect(f.sha256).toBe(sha256Hex(FOTO));
    expect(f.arquivoPendente).toBe(false);
    expect(mem.arquivos.get(f.chaveArquivo!)!.bytes).toEqual(FOTO);
    // A miniatura: no banco como sempre (offline do app) E fora, com cache longo
    expect(f.miniatura).toBe(MINI_URL);
    expect(f.chaveMiniatura).toMatch(/^e1\/chat-miniatura\//);
    expect(mem.arquivos.get(f.chaveMiniatura!)).toMatchObject({ bytes: MINI, cacheSegundos: CACHE_MINIATURA_SEGUNDOS });
    expect(f.tipo).toBe("image/jpeg");
    expect(f.tamanho).toBe(FOTO.length);
  });

  it("o que uma linha referencia nunca se apaga: nem a foto inteira, nem a miniatura", async () => {
    definirArmazenamento(mem);
    expect((await fotoDoApp("ref-1")).ok).toBe(true);
    const f = await linha("ref-1");
    const { apagarNuncaReferenciado } = await import("@/lib/arquivos/servidor");
    expect(await apagarNuncaReferenciado(f.chaveArquivo!)).toBe(false);
    expect(await apagarNuncaReferenciado(f.chaveMiniatura!)).toBe(false);
    expect(mem.arquivos.has(f.chaveArquivo!)).toBe(true);
    expect(mem.arquivos.has(f.chaveMiniatura!)).toBe(true);
  });

  it("DESLIGADO (sem token): grava no banco como hoje e marca para migrar depois", async () => {
    definirArmazenamento(null);
    expect((await fotoDoApp("desl-1")).ok).toBe(true);
    const f = await linha("desl-1");
    expect(f).toMatchObject({ conteudo: FOTO_URL, miniatura: MINI_URL, chaveArquivo: null, chaveMiniatura: null, sha256: null, arquivoPendente: true });
  });

  for (const falha of ["gravar", "ler", "corromper"] as const) {
    it(`falha no meio (${falha}): a foto cai no banco, marcada, e nada fica órfão no armazenamento`, async () => {
      definirArmazenamento(mem);
      mem.falhar.add(falha);
      const cid = `falha-${falha}`;
      expect((await fotoDoApp(cid)).ok).toBe(true);
      const f = await linha(cid);
      expect(f).toMatchObject({ conteudo: FOTO_URL, chaveArquivo: null, sha256: null, arquivoPendente: true, miniatura: MINI_URL });
      // O que ficou no armazenamento é só o que a linha referencia (a miniatura, enviada à parte)
      expect([...mem.arquivos.keys()]).toEqual(f.chaveMiniatura ? [f.chaveMiniatura] : []);
    });
  }

  it("o banco falha depois do envio: os arquivos enviados são apagados (nenhum órfão, nenhuma linha)", async () => {
    definirArmazenamento(mem);
    const { prisma: p } = await import("@/lib/prisma");
    // O create da mensagem falha uma vez, DEPOIS de os arquivos terem sido enviados e conferidos
    const delegado = p.osComentario as unknown as { create: (...a: unknown[]) => unknown };
    const original = delegado.create;
    delegado.create = () => Promise.reject(new Error("banco caiu"));
    let r: { ok: boolean };
    try { r = await fotoDoApp("banco-cai"); } finally { delegado.create = original; }
    expect(r.ok).toBe(false);
    expect(await prisma.osComentario.count({ where: { clientId: "banco-cai" } })).toBe(0);
    expect(mem.arquivos.size).toBe(0);
    expect(mem.apagadas).toHaveLength(2);
  });

  it("a mesma gravação reenviada (clientId) não envia o arquivo de novo", async () => {
    definirArmazenamento(mem);
    expect((await fotoDoApp("reenvio-1")).ok).toBe(true);
    expect(mem.arquivos.size).toBe(2);
    expect((await fotoDoApp("reenvio-1")).ok).toBe(true);
    expect(mem.arquivos.size).toBe(2);
    // Nem enviou-e-apagou: o reenvio volta antes de enviar
    expect(mem.apagadas).toEqual([]);
    expect(await prisma.osComentarioFoto.count({ where: { comentario: { clientId: "reenvio-1" } } })).toBe(1);
  });

  it("ampliar: os MESMOS bytes com a foto fora e com a foto no banco — no escritório e no app", async () => {
    definirArmazenamento(mem);
    await fotoDoApp("amp-fora");
    definirArmazenamento(null);
    await fotoDoApp("amp-banco");
    definirArmazenamento(mem);
    for (const cid of ["amp-fora", "amp-banco"]) {
      const { id } = await linha(cid);
      for (const [rota, quem] of [["conversas/fotos/[fotoId]", comoAdmin], ["tecnico/conversas/fotos/[fotoId]", comoTecnico]] as const) {
        quem();
        const r = await chamar(rota, { fotoId: id });
        expect(r.status, `${rota} ${cid}`).toBe(200);
        expect(r.bytes, `${rota} ${cid}`).toEqual(FOTO);
        expect(r.headers.get("Content-Type")).toBe("image/jpeg");
        expect(r.headers.get("X-Content-Type-Options")).toBe("nosniff");
      }
      // Escritório: a foto de uma mensagem nunca muda, o navegador guarda (ampliar de novo não relê o banco)
      comoAdmin();
      const r = await chamar("conversas/fotos/[fotoId]", { fotoId: id });
      expect(r.headers.get("Cache-Control"), cid).toBe(`private, max-age=${CACHE_ARQUIVO_FIXO_SEGUNDOS}, immutable`);
    }
  });

  it("outra empresa: 404 em ampliar e na miniatura (escritório e app); chave de outra empresa numa linha: 404", async () => {
    definirArmazenamento(mem);
    await fotoDoApp("iso-1");
    const { id } = await linha("iso-1");
    for (const [rota, quem] of [
      ["conversas/fotos/[fotoId]", comoOutraEmpresa], ["conversas/fotos/[fotoId]/miniatura", comoOutraEmpresa], ["tecnico/conversas/fotos/[fotoId]", comoTecnicoOutraEmpresa],
    ] as const) {
      quem();
      const r = await chamar(rota, { fotoId: id });
      expect(r.status, rota).toBe(404);
      expect(texto(r.bytes)).not.toContain("resto-da-imagem");
    }
    // O técnico não usa a rota do escritório
    comoTecnico();
    expect((await chamar("conversas/fotos/[fotoId]/miniatura", { fotoId: id })).status).toBeGreaterThanOrEqual(403);
    // Uma linha que aponta para a chave de OUTRA empresa (nunca deveria existir): a leitura recusa
    const outra = (await linha("iso-1")).chaveArquivo!.replace(/^e1\//, "e2/");
    await prisma.osComentarioFoto.update({ where: { id }, data: { chaveArquivo: outra } });
    comoAdmin();
    expect((await chamar("conversas/fotos/[fotoId]", { fotoId: id })).status).toBe(404);
  });

  it("a rota da miniatura (escritório): a mesma miniatura, de fora ou do banco, com cache longo e privado", async () => {
    definirArmazenamento(mem);
    await fotoDoApp("mini-fora");
    definirArmazenamento(null);
    await fotoDoApp("mini-banco");
    definirArmazenamento(mem);
    comoAdmin();
    for (const cid of ["mini-fora", "mini-banco"]) {
      const r = await chamar("conversas/fotos/[fotoId]/miniatura", { fotoId: (await linha(cid)).id });
      expect(r.status, cid).toBe(200);
      expect(r.bytes, cid).toEqual(MINI);
      expect(r.headers.get("Cache-Control")).toBe(`private, max-age=${CACHE_MINIATURA_SEGUNDOS}, immutable`);
      expect(r.headers.get("X-Content-Type-Options")).toBe("nosniff");
    }
    // O armazenamento falha na hora de ler: a do banco (a miniatura mora nos dois)
    mem.falhar.add("ler");
    const r = await chamar("conversas/fotos/[fotoId]/miniatura", { fotoId: (await linha("mini-fora")).id });
    expect(r.status).toBe(200);
    expect(r.bytes).toEqual(MINI);
  });

  it("o escritório recebe a miniatura como endereço (nem a foto inteira nem a miniatura embutida); o app, embutida", async () => {
    definirArmazenamento(mem);
    await fotoDoApp("tela-os");
    await fotoDoApp("tela-sem-os", { semOs: true });
    const fotoOs = await linha("tela-os");
    const fotoSemOs = await linha("tela-sem-os");
    // Uma resposta do escritório citando a foto (a citação também leva o endereço)
    comoAdmin();
    const citada = await prisma.osComentario.findFirstOrThrow({ where: { clientId: "tela-os" }, select: { id: true } });
    const resp = await chamar("ordens/[id]/comentarios", { id: "os1" }, "", "POST", { texto: "recebido", respostaA: { id: citada.id } });
    expect(resp.status).toBe(201);

    const escritorio: [string, Record<string, string>][] = [["conversas/[osId]", { osId: "os1" }], ["conversas/pessoas/[usuarioId]", { usuarioId: "uT" }], ["ordens/[id]/comentarios", { id: "os1" }]];
    for (const [rota, params] of escritorio) {
      comoAdmin();
      consultas.length = 0;
      const r = await chamar(rota, params);
      // A lista do escritório não lê a miniatura base64 do banco (só o id; a imagem vem da rota, com cache)
      expect(consultas.length, rota).toBeGreaterThan(0);
      expect(consultas.filter((q) => q.includes('"miniatura"')), rota).toEqual([]);
      expect(r.status, rota).toBe(200);
      const corpo = texto(r.bytes);
      expect(corpo, rota).not.toContain("data:image");
      expect(corpo, rota).toContain(`/api/conversas/fotos/${fotoOs.id}/miniatura`);
      const msgs: any[] = JSON.parse(corpo).mensagens ?? JSON.parse(corpo).comentarios;
      const daCitacao = msgs.find((m) => m.texto === "recebido");
      expect(daCitacao?.respostaA?.miniatura, rota).toBe(`/api/conversas/fotos/${fotoOs.id}/miniatura`);
    }
    comoAdmin();
    expect(texto((await chamar("conversas/pessoas/[usuarioId]", { usuarioId: "uT" })).bytes)).toContain(`/api/conversas/fotos/${fotoSemOs.id}/miniatura`);

    // O app do técnico: a miniatura EMBUTIDA, como antes (a conversa offline fica no aparelho) — e nunca a foto inteira
    for (const [rota, params] of [["tecnico/conversas", {}], ["tecnico/atividades/[atividadeId]", { atividadeId: "a1" }]] as const) {
      comoTecnico();
      const r = await chamar(rota, params);
      expect(r.status, rota).toBe(200);
      const corpo = texto(r.bytes);
      expect(corpo, rota).toContain(MINI_URL);
      expect(corpo, rota).not.toContain(FOTO_URL);
      expect(corpo, rota).not.toContain("/miniatura\"");
    }
  });
});
