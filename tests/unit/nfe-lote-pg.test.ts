/**
 * NF-e de produto em lote (PR3b) — PlugNotas sandbox FALSO no fetch, Prisma real num PostgreSQL real, pelas rotas de
 * verdade (/api/fiscal/nfe/lote...). Prova:
 *  - PERMISSÃO: sem Financeiro › Emitir NF-e não confere nem emite;
 *  - conferir: diz, por receita, se está pronta (do orçamento), o que falta (receita sem orçamento, produto sem NCM,
 *    parcela) e se já tem nota; nada é enviado nem numerado; repetidas contam uma vez; o limite do lote;
 *  - emitir: só as prontas, uma por vez, números em sequência; a que tem pendência ou já tem nota fica de fora SEM
 *    gastar número; a recusa do PlugNotas numa não para as outras;
 *  - o que falta no EMITENTE aparece uma vez, em cima, e nenhuma nota sai;
 *  - ISOLAMENTO: a empresa B não confere nem emite as receitas da A.
 *
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/nfe-lote-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_nfe_lote_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const SANDBOX = "https://api.sandbox.plugnotas.com.br";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const logar = (id: string, empresaId: string, quem: "tudo" | "fiscal" = "tudo") => {
  sessao.atual = { user: {
    id, name: id, email: `${id}@x.com`, empresaId, role: quem === "tudo" ? "ADMIN" : "OPERADOR", tecnicoId: null,
    permissoes: quem === "tudo" ? permissoesTotais() : montarPermissoes({ financeiro: ["visualizar", "fiscal"] }),
  } };
};

/* PlugNotas falso: registra as chamadas; com `recusarPrimeira`, o primeiro POST /nfe volta com 400 (recusa) */
const plug = { chamadas: [] as { metodo: string; caminho: string; json?: any }[], recusarPrimeira: false, seq: 0 };
function instalarPlug() {
  vi.stubGlobal("fetch", async (entrada: string | URL, init: RequestInit = {}) => {
    const url = String(entrada);
    if (!url.startsWith(SANDBOX)) return new Response(JSON.stringify({}), { status: 404 });
    const caminho = url.slice(SANDBOX.length);
    const metodo = String(init.method ?? "GET");
    const json = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
    plug.chamadas.push({ metodo, caminho, json });
    if (metodo === "POST" && caminho === "/nfe") {
      if (plug.recusarPrimeira) {
        plug.recusarPrimeira = false;
        return new Response(JSON.stringify({ error: { message: "Falha na validação do JSON", data: { fields: { "destinatario.endereco.cep": "CEP inválido" } } } }), { status: 400 });
      }
      const id = `pn-${++plug.seq}`;
      return new Response(JSON.stringify({ documents: [{ idIntegracao: json[0].idIntegracao, id }], protocol: `prot-${plug.seq}` }), { status: 200 });
    }
    return new Response(JSON.stringify({}), { status: 200 });
  });
}

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("NF-e de produto: emissão em lote (PostgreSQL real)", () => {
  let prisma: any;
  let conferir: typeof import("@/app/api/fiscal/nfe/lote/conferir/route");
  let lote: typeof import("@/app/api/fiscal/nfe/lote/route");
  const req = (url: string, corpo: unknown) =>
    new Request(`http://localhost${url}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const pedirConferencia = async (ids: string[]) => {
    const r = await conferir.POST(req("/api/fiscal/nfe/lote/conferir", { origens: ids.map((id) => ({ tipo: "RECEITA", id })) }));
    return { status: r.status, corpo: await r.json() };
  };
  const emitirLote = async (ids: string[]) => {
    const r = await lote.POST(req("/api/fiscal/nfe/lote", { origens: ids.map((id) => ({ tipo: "RECEITA", id })) }));
    return { status: r.status, corpo: await r.json() };
  };
  const proximo = async () => (await prisma.nfeSerie.findFirst({ where: { empresaId: "e1" } }))?.proximoNumero ?? 1;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    process.env.PLUGNOTAS_API_TOKEN = "token-sandbox-teste";
    delete process.env.PLUGNOTAS_API_URL;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    conferir = await import("@/app/api/fiscal/nfe/lote/conferir/route");
    lote = await import("@/app/api/fiscal/nfe/lote/route");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total (fictícia)", cnpj: "12345678000190", email: "e@x.com", inscricaoEstadual: "244.555.666.777", estado: "SP" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.empresaFiscal.create({ data: {
      empresaId: "e1", status: "ATIVO", ambiente: "HOMOLOGACAO", emitenteAmbiente: "HOMOLOGACAO", emitenteCnpj: "12345678000190",
      regimeTributario: "SIMPLES_NACIONAL", codigoMunicipio: "3509502", municipioNome: "Campinas", municipioUf: "SP", certificadoValidoAte: new Date("2030-01-01"),
    } });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x", role: "ADMIN" },
      { id: "u2", empresaId: "e2", nome: "Bia", email: "b@x.com", senha: "x", role: "ADMIN" },
    ] });
    const endereco = { endereco: "Rua das Palmeiras", numero: "100", bairro: "Centro", cidade: "Campinas", estado: "SP", cep: "13010000", codigoIbge: "3509502" };
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Escola Técnica Exemplo (fictícia)", cpfCnpj: "11222333000181", indicadorInscricaoEstadual: "NAO_CONTRIBUINTE", ...endereco },
      { id: "c2", empresaId: "e1", nome: "Secretaria Exemplo (fictícia)", cpfCnpj: "11444777000161", indicadorInscricaoEstadual: "NAO_CONTRIBUINTE", ...endereco },
    ] });
    await prisma.produto.createMany({ data: [
      { id: "pComp", empresaId: "e1", codigo: 12, nome: "Compressor rotativo (fictício)", unidade: "un", ncm: "84143011" },
      { id: "pSemNcm", empresaId: "e1", codigo: 14, nome: "Suporte sem NCM (fictício)", unidade: "un" },
    ] });
    await prisma.regraFiscalProduto.create({ data: { empresaId: "e1", nome: "Simples sem crédito", csosn: "102" } });
    const orc = (id: string, clienteId: string) => ({ id, empresaId: "e1", clienteId, codigo: id.toUpperCase(), nome: id, criadoPorId: "u1", status: "APROVADO", tokenPublico: `tok-${id}` });
    await prisma.orcamento.createMany({ data: [orc("orcA", "c1"), orc("orcB", "c2"), orc("orcC", "c1"), orc("orcD", "c2"), orc("orcE", "c2"), orc("orcN", "c1")] });
    await prisma.orcamentoProduto.createMany({ data: [
      { orcamentoId: "orcA", produtoId: "pComp", descricao: "Compressor", quantidade: 1, valorUnitario: 1800, valorTotal: 1800, ordem: 0 },
      { orcamentoId: "orcB", produtoId: "pComp", descricao: "Compressor", quantidade: 2, valorUnitario: 1800, valorTotal: 3600, ordem: 0 },
      { orcamentoId: "orcC", produtoId: "pComp", descricao: "Compressor", quantidade: 1, valorUnitario: 900, valorTotal: 900, ordem: 0 },
      { orcamentoId: "orcD", produtoId: "pComp", descricao: "Compressor", quantidade: 1, valorUnitario: 500, valorTotal: 500, ordem: 0 },
      { orcamentoId: "orcE", produtoId: "pComp", descricao: "Compressor", quantidade: 1, valorUnitario: 700, valorTotal: 700, ordem: 0 },
      { orcamentoId: "orcN", produtoId: "pSemNcm", descricao: "Suporte", quantidade: 1, valorUnitario: 40, valorTotal: 40, ordem: 0 },
    ] });
    const rec = (id: string, clienteId: string, extra: Record<string, unknown> = {}) => ({ id, empresaId: "e1", clienteId, numero: id.toUpperCase(), descricao: id, valor: 100, ...extra });
    await prisma.contaReceber.createMany({ data: [
      rec("crA", "c1", { orcamentoId: "orcA", valor: 1800 }),
      rec("crB", "c2", { orcamentoId: "orcB", valor: 3600 }),
      rec("crC", "c1", { orcamentoId: "orcC", valor: 900 }),
      rec("crD", "c2", { orcamentoId: "orcD", valor: 500 }),
      rec("crE", "c2", { orcamentoId: "orcE", valor: 700 }),
      rec("crN", "c1", { orcamentoId: "orcN", valor: 40 }),
      rec("crSem", "c1"),
      rec("crCanc", "c1", { orcamentoId: "orcA", status: "CANCELADO" }),
    ] });
    await prisma.contaReceber.create({ data: rec("crParc", "c1", { lancamentoId: "crA", parcelaNumero: 2 }) });
  });

  beforeEach(() => { plug.chamadas = []; plug.recusarPrimeira = false; instalarPlug(); });

  afterAll(async () => {
    vi.unstubAllGlobals();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("PERMISSÃO: sem Financeiro › Emitir NF-e não confere nem emite", async () => {
    logar("u1", "e1", "fiscal");
    expect((await pedirConferencia(["crA"])).status).toBe(403);
    expect((await emitirLote(["crA"])).status).toBe(403);
    expect(plug.chamadas).toHaveLength(0);
  });

  it("conferir: pronta, o que falta (com atalho) por receita; repetida conta uma vez; nada enviado nem numerado", async () => {
    logar("u1", "e1");
    const { status, corpo } = await pedirConferencia(["crA", "crB", "crN", "crSem", "crCanc", "crParc", "crA"]);
    expect(status).toBe(200);
    expect(corpo.origens.map((o: any) => o.origem.id)).toEqual(["crA", "crB", "crN", "crSem", "crCanc", "crParc"]);
    const por = Object.fromEntries(corpo.origens.map((o: any) => [o.origem.id, o]));
    expect(por.crA).toMatchObject({ pronta: true, destinatario: "Escola Técnica Exemplo (fictícia)", naturezaNome: "Venda a não contribuinte", valorTotal: 1800, itens: 1 });
    expect(por.crB).toMatchObject({ pronta: true, valorTotal: 3600 });
    expect(por.crN.pronta).toBe(false);
    expect(por.crN.pendencias).toEqual([expect.objectContaining({ texto: expect.stringMatching(/sem NCM/), link: expect.stringMatching(/^\/configuracoes\?aba=\w+&secao=produtos&q=/) })]);
    expect(por.crSem.pendencias).toEqual([expect.objectContaining({ rotuloLink: "Abrir a receita", link: "/financeiro/contas-receber?conta=crSem" })]);
    expect(por.crCanc.pendencias[0].texto).toMatch(/cancelada/);
    expect(por.crParc.pendencias[0].texto).toMatch(/parcela/);
    expect(corpo).toMatchObject({ prontas: 2, pendenciasEmitente: [], serie: { serie: 1, proximoNumero: 1 } });
    expect(plug.chamadas).toHaveLength(0);
    expect(await prisma.notaFiscalProduto.count()).toBe(0);
  });

  it("limite do lote e lista vazia", async () => {
    logar("u1", "e1");
    expect((await pedirConferencia([])).status).toBe(400);
    const muitas = Array.from({ length: 31 }, (_, i) => `x${i}`);
    const r = await pedirConferencia(muitas);
    expect(r.status).toBe(400);
    expect(r.corpo.erro).toMatch(/Até 30/);
  });

  it("emitir: só as prontas, números em sequência; pendência fica de fora sem gastar número", async () => {
    logar("u1", "e1");
    const { status, corpo } = await emitirLote(["crA", "crN", "crB"]);
    expect(status).toBe(200);
    const r = corpo.resultados;
    expect(r.map((x: any) => [x.origem.id, x.nota?.numero ?? null, x.nota?.status ?? null])).toEqual([
      ["crA", 1, "PROCESSANDO"], ["crN", null, null], ["crB", 2, "PROCESSANDO"],
    ]);
    expect(r[1].pendencias).toHaveLength(1);
    expect(plug.chamadas.filter((c) => c.caminho === "/nfe").map((c) => String(c.json[0].numero))).toEqual(["1", "2"]);
    expect(await proximo()).toBe(3);
  });

  it("a que já tem nota fica de fora; a recusa do PlugNotas numa não para as outras", async () => {
    logar("u1", "e1");
    const conf = await pedirConferencia(["crA", "crC", "crD"]);
    expect(conf.corpo.origens[0]).toMatchObject({ pronta: false, notaExistente: { numero: 1 } });
    expect(conf.corpo.prontas).toBe(2);
    plug.recusarPrimeira = true;
    const antes = await proximo();
    const { corpo } = await emitirLote(["crA", "crC", "crD"]);
    expect(corpo.resultados[0]).toMatchObject({ nota: null, erro: expect.stringMatching(/já tem NF-e|em transmissão/) });
    expect(corpo.resultados[1].nota).toMatchObject({ status: "REJEITADO", numero: antes });
    expect(corpo.resultados[1].nota.motivo).toMatch(/CEP/);
    expect(corpo.resultados[2].nota).toMatchObject({ status: "PROCESSANDO", numero: antes + 1 });
    expect(await proximo()).toBe(antes + 2);
  });

  it("falta no EMITENTE: aparece uma vez, em cima, e nenhuma nota sai", async () => {
    logar("u1", "e1");
    await prisma.empresa.update({ where: { id: "e1" }, data: { inscricaoEstadual: null } });
    try {
      const conf = await pedirConferencia(["crE", "crB"]);
      expect(conf.corpo.pendenciasEmitente).toEqual([expect.objectContaining({ texto: expect.stringMatching(/inscrição estadual/) })]);
      expect(conf.corpo.origens.every((o: any) => o.pendencias.every((p: any) => p.area !== "emitente"))).toBe(true);
      const antes = await proximo();
      const { corpo } = await emitirLote(["crE"]);
      expect(corpo.resultados[0]).toMatchObject({ nota: null, pendencias: [expect.objectContaining({ area: "emitente" })] });
      expect(await proximo()).toBe(antes);
    } finally {
      await prisma.empresa.update({ where: { id: "e1" }, data: { inscricaoEstadual: "244.555.666.777" } });
    }
  });

  it("ISOLAMENTO: a empresa B não confere nem emite as receitas da A", async () => {
    logar("u2", "e2");
    const conf = await pedirConferencia(["crB"]);
    expect(conf.corpo.origens[0]).toMatchObject({ pronta: false, rotulo: null });
    expect(conf.corpo.origens[0].pendencias[0].texto).toMatch(/não encontrada/);
    const antes = await prisma.notaFiscalProduto.count();
    const { corpo } = await emitirLote(["crB"]);
    expect(corpo.resultados[0]).toMatchObject({ nota: null, erro: expect.stringMatching(/não encontrada/) });
    expect(await prisma.notaFiscalProduto.count()).toBe(antes);
  });
});
