/**
 * Projetos / obras (O-5, o diário no envio) — o diário de obra no relatório da obra e no boletim de medição, com Prisma real,
 * PostgreSQL real e as rotas reais: o envio com o diário (a trilha e o link assinado), o diário do cliente sem as
 * observações do campo, sem a observação da pausa e com as anotações só quando pedidas, o PDF público com e sem a
 * assinatura válida, a foto pública (só da obra, do período, do link válido e da obra ativa), o boletim no período da
 * medição e o isolamento entre empresas. Dados fictícios.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/projetos-diario-cliente-pg
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import { PNG, dataUrl, textoDoPdf } from "./pmoc-pdf-util";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_projetos_diario_cliente_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Gabriela (fictícia)", email: "g@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/x${query ? `?${query}` : ""}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  const tipo = res.headers.get("content-type") ?? "";
  return { status: res.status, tipo, json: tipo.includes("json") ? await res.json().catch(() => null) : null, bytes: tipo.includes("json") ? null : new Uint8Array(await res.arrayBuffer()) };
}
/** As rotas públicas (o link do cliente), sem sessão */
async function publico(modulo: string, params: Record<string, string>, query: string) {
  const mod = await import(/* @vite-ignore */ `@/app/(publico)/obra/${modulo}/route`);
  const res: Response = await mod.GET(new NextRequest(`http://localhost/obra/x${query ? `?${query}` : ""}`), { params: Promise.resolve(params) });
  const tipo = res.headers.get("content-type") ?? "";
  return { status: res.status, tipo, cache: res.headers.get("cache-control"), bytes: tipo.includes("json") ? null : new Uint8Array(await res.arrayBuffer()) };
}
const br = (dia: string, hora: string) => new Date(`${dia}T${hora}:00-03:00`);
const ENVIAR = "projetos/[id]/relatorio/enviar", PDF = "projetos/[id]/relatorio/pdf";
const ENVIAR_MEDICAO = "projetos/[id]/medicoes/[medicaoId]/enviar", BOLETIM = "projetos/[id]/medicoes/[medicaoId]/boletim";
const FOTO_PUBLICA = "diario/foto/[fotoId]", PDF_RELATORIO = "relatorio/[token]/pdf", PDF_BOLETIM = "medicao/[token]/pdf";
const AGORA = br("2027-02-15", "12:00");
const IMG = dataUrl(PNG, "image/png");
/** Quantas imagens o PDF embute (a empresa não tem logo: só as fotos do diário) */
async function imagensDoPdf(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes);
  const imagens = doc.context.enumerateIndirectObjects().filter(([, o]) => o instanceof PDFRawStream && String(o.dict.get(PDFName.of("Subtype"))) === "/Image");
  // A transparência do PNG é outra imagem (a máscara): não conta
  const mascaras = new Set(imagens.map(([, o]) => String((o as PDFRawStream).dict.get(PDFName.of("SMask")))));
  return imagens.filter(([ref]) => !mascaras.has(String(ref))).length;
}

describe.skipIf(!URL_PG)("Projetos O-5, o diário no envio — o diário de obra para o cliente (PostgreSQL real)", () => {
  let prisma: any;
  let obra: string, os1: string;
  const novaOs = async (projetoId: string, numero: string, status: string, extra: Record<string, unknown> = {}, empresaId = "e1", clienteId = "c1") => {
    const o = await prisma.ordemServico.create({ data: { empresaId, numero, clienteId, criadoPorId: empresaId === "e1" ? "uA" : "uB", descricao: `OS ${numero} (fictícia)`, status, ...extra } });
    await prisma.projetoOs.create({ data: { empresaId, projetoId, ordemServicoId: o.id, origem: "VINCULADA" } });
    return o.id as string;
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["projetos", ENVIAR, PDF, ENVIAR_MEDICAO, BOLETIM].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await Promise.all([FOTO_PUBLICA, PDF_RELATORIO, PDF_BOLETIM].map((r) => import(/* @vite-ignore */ `@/app/(publico)/obra/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Gabriela (fictícia)", email: "g@x.exemplo", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto (fictício)", email: "b@x.exemplo", senha: "x" }] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Condomínio Aurora (fictício)", cpfCnpj: "11222333000181", celular: "62999990000", email: "sindico@aurora.exemplo" },
      { id: "c2", empresaId: "e2", nome: "Cliente da outra (fictício)", cpfCnpj: "11444777000161" },
    ] });
    await prisma.unidade.createMany({ data: [{ id: "un1", empresaId: "e1", clienteId: "c1", nome: "Torre A" }, { id: "un2", empresaId: "e2", clienteId: "c2", nome: "Bloco B" }] });
    await prisma.equipamento.createMany({ data: [
      { id: "eq1", empresaId: "e1", unidadeId: "un1", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca (fictícia)", modelo: "M1", nome: "Split hall" },
      { id: "eq2", empresaId: "e2", unidadeId: "un2", tipo: "AR_CONDICIONADO_SPLIT", marca: "Marca (fictícia)", modelo: "M2", nome: "Split sala" },
    ] });
    await prisma.tecnico.createMany({ data: [
      { id: "rita", empresaId: "e1", nome: "Rita Campos (fictícia)", cpf: "00000000191", telefone: "62999990001" },
      { id: "bruno", empresaId: "e1", nome: "Bruno Lima (fictício)", cpf: "00000000272", telefone: "62999990002" },
      { id: "tB", empresaId: "e2", nome: "Técnico da outra (fictício)", cpf: "00000000353", telefone: "62999990003" },
    ] });
  }, 180_000);
  afterAll(async () => { vi.useRealTimers(); await prisma?.$disconnect(); execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  beforeEach(async () => {
    vi.useRealTimers();
    await prisma.contaReceber.deleteMany({});
    await prisma.projeto.deleteMany({});
    await prisma.ordemServico.deleteMany({});
    await prisma.numeracao.deleteMany({});
    como();
    obra = (await chamar("projetos", "POST", {}, { titulo: "Galpão logístico (fictício)", clienteId: "c1", unidadeId: "un1", dataInicio: "2027-01-04", dataFim: "2027-02-26" })).json.id;
    os1 = await novaOs(obra, "OS-901", "CONCLUIDA", { dataConclusao: br("2027-01-05", "11:00") });
    // O relógio de verdade está em 2026; os dados são de 2027
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(AGORA);
  });
  afterEach(() => { vi.useRealTimers(); });

  /**
   * A atividade da OS-901 de 04 a 05/01 (Rita e Bruno), com impedimento (e a observação dele), duas fotos (a de
   * atendimento e a imagem anexada), a observação do campo e a anotação do escritório em 05/01; uma foto de 06/01.
   */
  async function cenario() {
    const a1 = await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: os1, titulo: "Fixação dos suportes", tecnicoId: "rita", status: "CONCLUIDA",
      iniciadaEm: br("2027-01-04", "08:00"), concluidaEm: br("2027-01-05", "11:00"), resumo: "12 suportes fixados no 2º pavimento." } });
    await prisma.atividadeTecnico.create({ data: { atividadeId: a1.id, tecnicoId: "bruno" } });
    await prisma.atividadePausa.create({ data: { empresaId: "e1", atividadeId: a1.id, inicio: br("2027-01-05", "09:00"), fim: br("2027-01-05", "09:40"), motivo: "Falta de energia (fictícia)", impedimento: true, observacao: "Quadro desligado pelo zelador Osvaldo", clientId: "p1" } });
    const foto = await prisma.fotoAtendimento.create({ data: { empresaId: "e1", atividadeId: a1.id, equipamentoId: "eq1", url: IMG, criadoEm: br("2027-01-05", "10:30") } });
    const anexo = await prisma.osAnexo.create({ data: { ordemServicoId: os1, atividadeId: a1.id, nome: "suporte.png", tipo: "image/png", tamanho: PNG.length, conteudo: IMG, criadoEm: br("2027-01-05", "10:40") } });
    const fotoDepois = await prisma.fotoAtendimento.create({ data: { empresaId: "e1", atividadeId: a1.id, equipamentoId: "eq1", url: IMG, criadoEm: br("2027-01-06", "09:00") } });
    await prisma.osComentario.create({ data: { empresaId: "e1", ordemServicoId: os1, atividadeId: a1.id, usuarioId: "uA", autorNome: "Rita Campos (fictícia)", origem: "APP", texto: "Laje sem furação prevista no eixo 3.", criadoEm: br("2027-01-04", "15:00") } });
    await prisma.projetoDiarioNota.create({ data: { empresaId: "e1", projetoId: obra, dia: new Date("2027-01-05T00:00:00.000Z"), clima: "CHUVOSO", visitaCliente: "Síndico vistoriou os suportes", observacao: "Concretagem adiada.", atualizadoPorId: "uA", atualizadoPorNome: "Gabriela (fictícia)" } });
    return { a1: a1.id as string, foto: foto.id as string, anexo: anexo.id as string, fotoDepois: fotoDepois.id as string };
  }
  const tokenDa = async (id = obra) => (await prisma.projeto.findUnique({ where: { id } })).relatorioToken as string;
  const oDe = (url: string) => new URL(url).searchParams.get("o")!;
  const SEGREDOS = /Laje sem furação|Quadro desligado|Osvaldo|Gabriela/;

  describe("o relatório da obra", () => {
    it("enviar com o diário: a trilha diz, o link leva o assinado; sem o diário o link não leva", async () => {
      await cenario();
      const r = await chamar(ENVIAR, "POST", { id: obra }, { canal: "LINK", de: "2027-01-01", ate: "2027-01-31", diario: true });
      expect(r.status).toBe(200);
      const token = await tokenDa();
      expect(r.json.publicUrl).toMatch(new RegExp(`^http://localhost/obra/relatorio/${token}\\?de=2027-01-01&ate=2027-01-31&o=[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]{22}$`));
      await chamar(ENVIAR, "POST", { id: obra }, { canal: "LINK", diario: true, anotacoes: true });
      const sem = await chamar(ENVIAR, "POST", { id: obra }, { canal: "LINK", anotacoes: true });
      expect(sem.json.publicUrl).toBe(`http://localhost/obra/relatorio/${token}`);
      expect((await prisma.projetoHistorico.findMany({ where: { projetoId: obra, acao: "RELATORIO" }, orderBy: { criadoEm: "asc" } })).map((h: any) => h.detalhes)).toEqual([
        "Enviou o relatório da obra pelo link copiado (01/01/2027 a 31/01/2027), com o diário de obra.",
        "Enviou o relatório da obra pelo link copiado (desde o início da obra), com o diário de obra e as anotações.",
        "Enviou o relatório da obra pelo link copiado (desde o início da obra).",
      ]);
    });

    it("carregarRelatorio com as opções conferidas: o diário sem a observação do campo, sem a observação da pausa e sem as anotações; com elas, as anotações", async () => {
      const { foto, anexo } = await cenario();
      const { lerOpcoesDiario } = await import("@/lib/projetos/opcoes-link");
      const { caminhoFotoClienteDiario } = await import("@/lib/projetos/diario");
      const { carregarRelatorio } = await import("@/lib/projetos/relatorio-server");
      const env = await chamar(ENVIAR, "POST", { id: obra }, { canal: "LINK", de: "2027-01-01", ate: "2027-01-31", diario: true });
      const token = await tokenDa(), o = oDe(env.json.publicUrl);
      const op = lerOpcoesDiario(o, token);
      expect(op).toEqual({ diario: true, anotacoes: false, de: "2027-01-01", ate: "2027-01-31" });
      const rel = (await carregarRelatorio({ token }, null, { de: "2027-01-01", ate: "2027-01-31" }, AGORA, { diario: { ...op, srcFoto: (f) => caminhoFotoClienteDiario(f.id, { relatorio: token }, o) } }))!;
      expect(rel.diario!.map((d) => [d.dia, d.pessoas])).toEqual([
        ["2027-01-06", []], ["2027-01-05", ["Bruno Lima (fictício)", "Rita Campos (fictícia)"]], ["2027-01-04", ["Bruno Lima (fictício)", "Rita Campos (fictícia)"]],
      ]);
      const dia5 = rel.diario![1];
      expect(dia5.nota).toBeNull();
      expect(dia5.itens).toEqual([{
        osNumero: "OS-901", etapa: null, titulo: "Fixação dos suportes", situacao: "Concluída", feito: "12 suportes fixados no 2º pavimento.", quantidade: null, unidade: null,
        pausas: [{ tipo: "IMPEDIMENTO", rotulo: "Impedimento", motivo: "Falta de energia (fictícia)" }],
        fotos: [foto, anexo].map((id) => ({ id, src: `/obra/diario/foto/${id}?r=${token}&o=${encodeURIComponent(o)}` })),
      }]);
      expect(JSON.stringify(rel.diario)).not.toMatch(SEGREDOS);
      expect(JSON.stringify(rel.diario)).not.toMatch(/Concretagem|Síndico vistoriou|Chuvoso/);
      // Com as anotações: a do escritório aparece (sem quem anotou)
      const comNotas = (await carregarRelatorio({ token }, null, { de: null, ate: null }, AGORA, { diario: { anotacoes: true, de: "2027-01-01", ate: "2027-01-31" } }))!;
      expect(comNotas.diario![1].nota).toEqual({ clima: "Chuvoso", visitaCliente: "Síndico vistoriou os suportes", observacao: "Concretagem adiada." });
      expect(JSON.stringify(comNotas.diario)).not.toMatch(SEGREDOS);
      // Sem período: a obra inteira, do início previsto (04/01) até hoje
      const inteira = (await carregarRelatorio({ token }, null, { de: null, ate: null }, AGORA, { diario: { anotacoes: false } }))!;
      expect(inteira.diario!.map((d) => d.dia)).toEqual(["2027-01-06", "2027-01-05", "2027-01-04"]);
      // Sem a opção, nada de diário
      expect((await carregarRelatorio({ token }, null))!.diario).toBeNull();
    });

    it("o PDF público: com o assinado válido, o diário (sem o que o cliente não vê); adulterado ou sem ele, o diário fica de fora", async () => {
      await cenario();
      const env = await chamar(ENVIAR, "POST", { id: obra }, { canal: "LINK", de: "2027-01-01", ate: "2027-01-31", diario: true });
      const token = await tokenDa(), o = oDe(env.json.publicUrl);
      const valido = await publico(PDF_RELATORIO, { token }, `de=2027-01-01&ate=2027-01-31&o=${encodeURIComponent(o)}`);
      expect([valido.status, valido.tipo]).toEqual([200, "application/pdf"]);
      const texto = await textoDoPdf(valido.bytes!);
      expect(texto).toContain("Diário de obra");
      expect(texto).toContain("Impedimento: Falta de energia (fictícia)");
      expect(texto).toContain("12 suportes fixados no 2º pavimento.");
      expect(texto).not.toMatch(SEGREDOS);
      expect(texto).not.toContain("Concretagem adiada.");
      // As miniaturas: a de 06/01 e as duas de 05/01
      expect(await imagensDoPdf(valido.bytes!)).toBe(3);
      // As anotações forjadas no payload: a assinatura não confere e o diário some
      const [payload, assinatura] = o.split(".");
      const forjado = `${Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, "base64url").toString()), a: 1 })).toString("base64url")}.${assinatura}`;
      for (const q of [`o=${encodeURIComponent(forjado)}`, `o=${encodeURIComponent(o.slice(0, -2))}xx`, ""]) {
        const r = await publico(PDF_RELATORIO, { token }, `de=2027-01-01&ate=2027-01-31&${q}`);
        expect(r.status).toBe(200);
        const t = await textoDoPdf(r.bytes!);
        expect(t).not.toContain("Diário de obra");
        expect(t).not.toContain("Concretagem adiada.");
        expect(await imagensDoPdf(r.bytes!)).toBe(0);
      }
    });

    it("o PDF do escritório: ?diario=1 traz o diário, ?anotacoes=1 as anotações; a outra empresa não vê", async () => {
      await cenario();
      const sem = await textoDoPdf((await chamar(PDF, "GET", { id: obra }, undefined, "de=2027-01-01&ate=2027-01-31")).bytes!);
      expect(sem).not.toContain("Diário de obra");
      const com = await textoDoPdf((await chamar(PDF, "GET", { id: obra }, undefined, "de=2027-01-01&ate=2027-01-31&diario=1")).bytes!);
      expect(com).toContain("Diário de obra");
      expect(com).not.toContain("Concretagem adiada.");
      const notas = await textoDoPdf((await chamar(PDF, "GET", { id: obra }, undefined, "de=2027-01-01&ate=2027-01-31&diario=1&anotacoes=1")).bytes!);
      expect(notas).toContain("Concretagem adiada.");
      expect(notas).toContain("Visita do cliente: Síndico vistoriou os suportes");
      expect(notas).not.toMatch(SEGREDOS);
      como(permissoesTotais(), "e2");
      expect((await chamar(PDF, "GET", { id: obra }, undefined, "diario=1&anotacoes=1")).status).toBe(404);
    });

    it("a foto pública: 200 da obra com o assinado válido; 404 sem ele, adulterado, de outra obra, de outra empresa, fora do período e da obra inativa", async () => {
      const { foto, anexo, fotoDepois } = await cenario();
      const env = await chamar(ENVIAR, "POST", { id: obra }, { canal: "LINK", de: "2027-01-01", ate: "2027-01-05", diario: true });
      const token = await tokenDa(), o = oDe(env.json.publicUrl);
      const pedir = (id: string, q: string) => publico(FOTO_PUBLICA, { fotoId: id }, q);
      const ok = await pedir(foto, `r=${token}&o=${encodeURIComponent(o)}`);
      expect([ok.status, ok.tipo]).toEqual([200, "image/png"]);
      // Fotos fora do banco (b): o navegador guarda (antes: só 1 hora); a miniatura da tela abre pelo mesmo link
      expect(ok.cache).toBe("private, max-age=86400");
      const ax = await pedir(anexo, `r=${token}&o=${encodeURIComponent(o)}`);
      expect([ax.status, ax.cache]).toEqual([200, "private, max-age=2592000, immutable"]);
      const mini = await pedir(foto, `r=${token}&o=${encodeURIComponent(o)}&tam=mini`);
      expect(mini.status).toBe(200);
      expect(mini.tipo).toMatch(/^image\//);
      expect((await pedir(anexo, `r=${token}&o=${encodeURIComponent(o)}&tam=mini`)).status).toBe(200);
      expect((await pedir(fotoDepois, `r=${token}&o=${encodeURIComponent(o)}&tam=mini`)).status).toBe(404);
      expect((await pedir(foto, `r=${token}`)).status).toBe(404);
      // Adulterado: troca o último caractere por OUTRO (se a assinatura já termina em "A", trocar por "A" não adultera nada)
      expect((await pedir(foto, `r=${token}&o=${encodeURIComponent(`${o.slice(0, -1)}${o.endsWith("A") ? "B" : "A"}`)}`)).status).toBe(404);
      expect((await pedir(foto, `r=tokeninexistenteaaaaaaaaaa&o=${encodeURIComponent(o)}`)).status).toBe(404);
      // Fora do período assinado (06/01)
      expect((await pedir(fotoDepois, `r=${token}&o=${encodeURIComponent(o)}`)).status).toBe(404);
      // A foto de outra obra da mesma empresa, pelo link desta
      const outra = (await chamar("projetos", "POST", {}, { titulo: "Outra obra (fictícia)", clienteId: "c1" })).json.id;
      const osOutra = await novaOs(outra, "OS-950", "CONCLUIDA");
      const aOutra = await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: osOutra, titulo: "Outra (fictícia)", tecnicoId: "rita", status: "CONCLUIDA", iniciadaEm: br("2027-01-05", "08:00"), concluidaEm: br("2027-01-05", "10:00") } });
      const fotoOutra = await prisma.fotoAtendimento.create({ data: { empresaId: "e1", atividadeId: aOutra.id, equipamentoId: "eq1", url: IMG, criadoEm: br("2027-01-05", "09:00") } });
      expect((await pedir(fotoOutra.id, `r=${token}&o=${encodeURIComponent(o)}`)).status).toBe(404);
      // A foto de outra empresa, pelo link desta
      como(permissoesTotais(), "e2");
      const obraB = (await chamar("projetos", "POST", {}, { titulo: "Obra da outra (fictícia)", clienteId: "c2" })).json.id;
      const osB = await novaOs(obraB, "OS-1", "CONCLUIDA", {}, "e2", "c2");
      const aB = await prisma.atividadeOs.create({ data: { empresaId: "e2", ordemServicoId: osB, titulo: "Da outra (fictícia)", tecnicoId: "tB", status: "CONCLUIDA", iniciadaEm: br("2027-01-05", "08:00"), concluidaEm: br("2027-01-05", "10:00") } });
      const fotoB = await prisma.fotoAtendimento.create({ data: { empresaId: "e2", atividadeId: aB.id, equipamentoId: "eq2", url: IMG, criadoEm: br("2027-01-05", "09:00") } });
      expect((await pedir(fotoB.id, `r=${token}&o=${encodeURIComponent(o)}`)).status).toBe(404);
      // O assinado de um link não abre outro: o da obra desta empresa no token da obra da outra
      await chamar(ENVIAR, "POST", { id: obraB }, { canal: "LINK", diario: true });
      expect((await pedir(fotoB.id, `r=${await tokenDa(obraB)}&o=${encodeURIComponent(o)}`)).status).toBe(404);
      // A obra inativa
      await prisma.projeto.update({ where: { id: obra }, data: { ativo: false } });
      expect((await pedir(foto, `r=${token}&o=${encodeURIComponent(o)}`)).status).toBe(404);
    });
  });

  describe("o boletim de medição", () => {
    const medicao = (situacao = "RASCUNHO") => prisma.projetoMedicao.create({ data: {
      empresaId: "e1", projetoId: obra, numero: 1, situacao, base: "ETAPAS", periodoInicio: new Date("2027-01-04"), periodoFim: new Date("2027-01-05"),
      valorBruto: 10000, valorLiquido: 9500, tokenPublico: "tokenmedicaodiario0001aaaa" } });

    it("enviar com o diário: o link leva o assinado e a trilha diz; carregarBoletim traz só o período da medição", async () => {
      const { foto, fotoDepois } = await cenario();
      // Uma atividade de 02/01, antes do período da medição
      await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: os1, titulo: "Marcação dos pontos", tecnicoId: "rita", status: "CONCLUIDA", iniciadaEm: br("2027-01-02", "08:00"), concluidaEm: br("2027-01-02", "12:00"), resumo: "Pontos marcados." } });
      const m = await medicao();
      const r = await chamar(ENVIAR_MEDICAO, "POST", { id: obra, medicaoId: m.id }, { canal: "LINK", diario: true, anotacoes: true });
      expect(r.status).toBe(200);
      expect(r.json.publicUrl).toMatch(/^http:\/\/localhost\/obra\/medicao\/tokenmedicaodiario0001aaaa\?o=[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{22}$/);
      expect((await prisma.projetoMedicaoEvento.findFirst({ where: { medicaoId: m.id, acao: "Copiou o link" } })).detalhes).toBe("Com o diário de obra e as anotações");
      expect((await prisma.projetoHistorico.findFirst({ where: { projetoId: obra, acao: "MEDICAO" } })).detalhes).toMatch(/^Medição 1 enviada ao cliente: R\$\s9\.500,00, com o diário de obra e as anotações\.$/);
      const semDiario = await chamar(ENVIAR_MEDICAO, "POST", { id: obra, medicaoId: m.id }, { canal: "LINK" });
      expect(semDiario.json.publicUrl).toBe("http://localhost/obra/medicao/tokenmedicaodiario0001aaaa");

      const { lerOpcoesDiario } = await import("@/lib/projetos/opcoes-link");
      const { carregarBoletim } = await import("@/lib/projetos/medicao-aprovacao-server");
      const o = oDe(r.json.publicUrl);
      const op = lerOpcoesDiario(o, m.tokenPublico);
      expect(op).toEqual({ diario: true, anotacoes: true, de: null, ate: null });
      const b = (await carregarBoletim({ token: m.tokenPublico }, null, AGORA, { diario: op }))!;
      expect(b.diario!.map((d) => d.dia)).toEqual(["2027-01-05", "2027-01-04"]);
      expect(b.diario![0].nota).toEqual({ clima: "Chuvoso", visitaCliente: "Síndico vistoriou os suportes", observacao: "Concretagem adiada." });
      expect(b.diario![0].itens[0].fotos.map((f) => f.id)).toContain(foto);
      expect(JSON.stringify(b.diario)).not.toMatch(SEGREDOS);
      expect(JSON.stringify(b.diario)).not.toMatch(/Pontos marcados|Marcação dos pontos/);
      expect((await carregarBoletim({ token: m.tokenPublico }, null, AGORA, { diario: { anotacoes: false } }))!.diario![0].nota).toBeNull();
      expect((await carregarBoletim({ token: m.tokenPublico }, null, AGORA))!.diario).toBeNull();

      // O PDF público com o assinado; a foto pública pela medição (a de 06/01 está fora do período)
      const pdf = await publico(PDF_BOLETIM, { token: m.tokenPublico }, `o=${encodeURIComponent(o)}`);
      expect(await textoDoPdf(pdf.bytes!)).toContain("Diário de obra");
      expect(await textoDoPdf((await publico(PDF_BOLETIM, { token: m.tokenPublico }, "")).bytes!)).not.toContain("Diário de obra");
      expect((await publico(FOTO_PUBLICA, { fotoId: foto }, `m=${m.tokenPublico}&o=${encodeURIComponent(o)}`)).status).toBe(200);
      expect((await publico(FOTO_PUBLICA, { fotoId: fotoDepois }, `m=${m.tokenPublico}&o=${encodeURIComponent(o)}`)).status).toBe(404);
      expect((await publico(FOTO_PUBLICA, { fotoId: foto }, `m=${m.tokenPublico}&o=${encodeURIComponent(o)}x`)).status).toBe(404);
      // O assinado da medição não vale como o do relatório
      await chamar(ENVIAR, "POST", { id: obra }, { canal: "LINK" });
      expect((await publico(FOTO_PUBLICA, { fotoId: foto }, `r=${await tokenDa()}&o=${encodeURIComponent(o)}`)).status).toBe(404);
      // De volta a rascunho (recusada): pelo link, nem o diário nem a foto
      await prisma.projetoMedicao.update({ where: { id: m.id }, data: { situacao: "RASCUNHO" } });
      expect((await carregarBoletim({ token: m.tokenPublico }, null, AGORA, { diario: op }))!.diario).toBeNull();
      expect((await publico(FOTO_PUBLICA, { fotoId: foto }, `m=${m.tokenPublico}&o=${encodeURIComponent(o)}`)).status).toBe(404);
    });

    it("o boletim do escritório: ?diario=1 traz o diário do período; a outra empresa não vê", async () => {
      await cenario();
      const m = await medicao("ENVIADA");
      const com = await chamar(BOLETIM, "GET", { id: obra, medicaoId: m.id }, undefined, "diario=1");
      expect(com.tipo).toBe("application/pdf");
      const texto = await textoDoPdf(com.bytes!);
      expect(texto).toContain("Diário de obra");
      expect(texto).not.toContain("Concretagem adiada.");
      expect(texto).not.toMatch(SEGREDOS);
      expect(await textoDoPdf((await chamar(BOLETIM, "GET", { id: obra, medicaoId: m.id }, undefined, "diario=1&anotacoes=1")).bytes!)).toContain("Concretagem adiada.");
      expect(await textoDoPdf((await chamar(BOLETIM, "GET", { id: obra, medicaoId: m.id })).bytes!)).not.toContain("Diário de obra");
      como(permissoesTotais(), "e2");
      expect((await chamar(BOLETIM, "GET", { id: obra, medicaoId: m.id }, undefined, "diario=1")).status).toBe(404);
      expect((await chamar(ENVIAR_MEDICAO, "POST", { id: obra, medicaoId: m.id }, { canal: "LINK", diario: true })).status).toBe(404);
      const { diarioDoCliente } = await import("@/lib/projetos/diario-server");
      await expect(diarioDoCliente("e2", obra, "2027-01-01", "2027-01-31", { anotacoes: true }, (f) => f.src)).rejects.toMatchObject({ status: 404 });
    });
  });
});
