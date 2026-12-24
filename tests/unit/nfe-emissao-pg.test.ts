/**
 * NF-e de produto (PR3) — a emissão pelo PlugNotas (sandbox FALSO no fetch), com o Prisma real num PostgreSQL real,
 * pelas rotas de verdade (/api/fiscal/nfe...). Prova:
 *  - PERMISSÃO: sem Financeiro › Emitir NF-e não vê a proposta nem emite (o Fiscal sozinho não basta);
 *  - a proposta do orçamento aprovado: natureza sugerida pelo cliente, CFOP da regra (dentro do estado), série padrão;
 *    orçamento não aprovado é recusado; produto sem NCM vira pendência com o atalho para o produto e NÃO emite nem
 *    gasta número;
 *  - emitir: o número sai da série (1, 2, …), o corpo leva a série e o número nossos, a NF-e é ligada no emitente uma
 *    vez; a mesma origem não emite duas vezes (409);
 *  - consultar: CONCLUIDO grava chave, protocolo e a data; o histórico registra a mudança;
 *  - recusa do PlugNotas = "com falha" com o motivo legível; a origem não emite outra (o número ficaria pulado);
 *    reenviar usa o MESMO número, um idIntegracao novo e, sem corpo, os produtos e o frete gravados;
 *  - envio sem resposta fica "em transmissão"; a consulta pelo nosso id que não acha a nota devolve para "com falha";
 *  - ISOLAMENTO: a empresa B não vê a proposta nem a nota da A.
 *
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/nfe-emissao-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { chaveDiaBR } from "@/lib/fuso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_nfe_emissao_${process.pid}`;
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

/* PlugNotas falso: registra as chamadas; respostas por "METODO /caminho" */
type Resp = { status: number; corpo?: unknown } | "rede";
const plug = { chamadas: [] as { metodo: string; caminho: string; token: string | null; json?: any }[], respostas: {} as Record<string, Resp>, seq: 0 };
function instalarPlug() {
  vi.stubGlobal("fetch", async (entrada: string | URL, init: RequestInit = {}) => {
    const url = String(entrada);
    if (!url.startsWith(SANDBOX)) return new Response(JSON.stringify({}), { status: 404 });
    const caminho = url.slice(SANDBOX.length);
    const metodo = String(init.method ?? "GET");
    const json = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
    plug.chamadas.push({ metodo, caminho, token: new Headers(init.headers).get("x-api-key"), json });
    const r = plug.respostas[`${metodo} ${caminho}`];
    if (r === "rede") throw new TypeError("fetch failed");
    if (r) return new Response(r.corpo === undefined ? null : JSON.stringify(r.corpo), { status: r.status });
    if (metodo === "POST" && caminho === "/nfe") {
      const id = `pn-${++plug.seq}`;
      return new Response(JSON.stringify({ documents: [{ idIntegracao: json[0].idIntegracao, id }], protocol: `prot-${plug.seq}` }), { status: 200 });
    }
    return new Response(JSON.stringify({}), { status: 200 });
  });
}

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("NF-e de produto: emissão pelo PlugNotas sandbox (PostgreSQL real)", () => {
  let prisma: any;
  let proposta: typeof import("@/app/api/fiscal/nfe/proposta/route");
  let colecao: typeof import("@/app/api/fiscal/nfe/route");
  let item: typeof import("@/app/api/fiscal/nfe/[id]/route");
  let reenviar: typeof import("@/app/api/fiscal/nfe/[id]/reenviar/route");
  const req = (url: string, method = "GET", corpo?: unknown) =>
    new Request(`http://localhost${url}`, { method, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const pedirProposta = async (corpo: unknown) => { const r = await proposta.POST(req("/api/fiscal/nfe/proposta", "POST", corpo)); return { status: r.status, corpo: await r.json() }; };
  const emitir = async (corpo: unknown) => { const r = await colecao.POST(req("/api/fiscal/nfe", "POST", corpo)); return { status: r.status, corpo: await r.json() }; };
  const consultar = async (id: string) => { const r = await item.GET(req(`/api/fiscal/nfe/${id}`), { params: Promise.resolve({ id }) }); return { status: r.status, corpo: await r.json() }; };
  const reenviarNota = async (id: string, corpo: unknown = {}) => {
    const r = await reenviar.POST(req(`/api/fiscal/nfe/${id}/reenviar`, "POST", corpo), { params: Promise.resolve({ id }) });
    return { status: r.status, corpo: await r.json() };
  };
  const ORC = { tipo: "ORCAMENTO", id: "orc1" };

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
    proposta = await import("@/app/api/fiscal/nfe/proposta/route");
    colecao = await import("@/app/api/fiscal/nfe/route");
    item = await import("@/app/api/fiscal/nfe/[id]/route");
    reenviar = await import("@/app/api/fiscal/nfe/[id]/reenviar/route");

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
    await prisma.cliente.create({ data: {
      id: "c1", empresaId: "e1", nome: "Escola Técnica Exemplo (fictícia)", cpfCnpj: "11222333000181", indicadorInscricaoEstadual: "NAO_CONTRIBUINTE",
      email: "contato@exemplo.com.br", emailsFaturamento: ["financeiro@exemplo.com.br"], endereco: "Rua das Palmeiras", numero: "100", bairro: "Centro",
      cidade: "Campinas", estado: "SP", cep: "13010000", codigoIbge: "3509502",
    } });
    await prisma.produto.createMany({ data: [
      { id: "pComp", empresaId: "e1", codigo: 12, nome: "Compressor rotativo (fictício)", unidade: "un", ncm: "84143011" },
      { id: "pTubo", empresaId: "e1", codigo: 13, nome: "Tubo de cobre 1/4 (fictício)", unidade: "m", ncm: "74111010" },
      { id: "pSemNcm", empresaId: "e1", codigo: 14, nome: "Suporte sem NCM (fictício)", unidade: "un" },
    ] });
    await prisma.regraFiscalProduto.create({ data: { empresaId: "e1", nome: "Simples sem crédito", csosn: "102", observacao: "Documento emitido por ME ou EPP optante pelo Simples Nacional." } });
    await prisma.orcamento.createMany({ data: [
      { id: "orc1", empresaId: "e1", clienteId: "c1", codigo: "ORC-001", nome: "Troca de compressor", criadoPorId: "u1", status: "APROVADO", tokenPublico: "tok-1" },
      { id: "orc2", empresaId: "e1", clienteId: "c1", codigo: "ORC-002", nome: "Rascunho", criadoPorId: "u1", status: "RASCUNHO", tokenPublico: "tok-2" },
      { id: "orc3", empresaId: "e1", clienteId: "c1", codigo: "ORC-003", nome: "Com item sem NCM", criadoPorId: "u1", status: "APROVADO", tokenPublico: "tok-3" },
    ] });
    await prisma.orcamentoProduto.createMany({ data: [
      { orcamentoId: "orc1", produtoId: "pComp", descricao: "Compressor rotativo (fictício)", quantidade: 1, valorUnitario: 1800, valorTotal: 1800, ordem: 0 },
      { orcamentoId: "orc1", produtoId: "pTubo", descricao: "Tubo de cobre 1/4 (fictício)", quantidade: 6, valorUnitario: 25.5, valorTotal: 153, ordem: 1 },
      { orcamentoId: "orc2", produtoId: "pComp", descricao: "Compressor", quantidade: 1, valorUnitario: 10, valorTotal: 10, ordem: 0 },
      { orcamentoId: "orc3", produtoId: "pSemNcm", descricao: "Suporte sem NCM (fictício)", quantidade: 2, valorUnitario: 40, valorTotal: 80, ordem: 0 },
    ] });
    await prisma.contaReceber.createMany({ data: [
      { id: "cr1", empresaId: "e1", clienteId: "c1", numero: "REC-1", descricao: "Venda de material (fictícia)", valor: 300, formaPagamento: "PIX" },
      { id: "cr2", empresaId: "e1", clienteId: "c1", numero: "REC-2", descricao: "Venda sem resposta (fictícia)", valor: 51 },
    ] });
  });

  beforeEach(() => { plug.chamadas = []; plug.respostas = {}; instalarPlug(); });

  afterAll(async () => {
    vi.unstubAllGlobals();
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("PERMISSÃO: só com Financeiro › Emitir NF-e (o Fiscal sozinho não basta)", async () => {
    logar("u1", "e1", "fiscal");
    expect((await pedirProposta({ origem: ORC })).status).toBe(403);
    expect((await emitir({ origem: ORC })).status).toBe(403);
    expect(plug.chamadas).toHaveLength(0);
  });

  it("proposta do orçamento aprovado: natureza pelo cliente, CFOP da regra, série 1, sem pendência", async () => {
    logar("u1", "e1");
    const { status, corpo } = await pedirProposta({ origem: ORC });
    expect(status).toBe(200);
    expect(corpo.pendencias).toEqual([]);
    expect(corpo.naturezas.find((n: any) => n.id === corpo.naturezaId).nome).toBe("Venda a não contribuinte");
    expect(corpo.itens.map((i: any) => [i.descricao, i.cfop, i.csosn, i.valorTotal])).toEqual([
      ["Compressor rotativo (fictício)", "5102", "102", 1800], ["Tubo de cobre 1/4 (fictício)", "5102", "102", 153],
    ]);
    expect(corpo.valores.valorTotal).toBe(1953);
    expect(corpo.series).toEqual([expect.objectContaining({ serie: 1, proximoNumero: 1, padrao: true })]);
    expect(corpo.destinatario).toMatchObject({ email: "financeiro@exemplo.com.br", indicadorIe: 9 });
    expect(corpo.informacoesComplementares).toBe("Documento emitido por ME ou EPP optante pelo Simples Nacional.");
    expect(plug.chamadas).toHaveLength(0);
  });

  it("orçamento não aprovado é recusado; produto sem NCM vira pendência, não emite e não gasta número", async () => {
    logar("u1", "e1");
    expect((await pedirProposta({ origem: { tipo: "ORCAMENTO", id: "orc2" } })).status).toBe(422);
    const p = await pedirProposta({ origem: { tipo: "ORCAMENTO", id: "orc3" } });
    expect(p.corpo.pendencias).toEqual([expect.objectContaining({ texto: expect.stringMatching(/sem NCM/), link: expect.stringMatching(/^\/configuracoes\?aba=\w+&secao=produtos&q=/), rotuloLink: "Abrir o produto" })]);
    const e = await emitir({ origem: { tipo: "ORCAMENTO", id: "orc3" } });
    expect(e.status).toBe(422);
    expect(e.corpo.pendencias).toHaveLength(1);
    expect(await prisma.notaFiscalProduto.count()).toBe(0);
    expect((await prisma.nfeSerie.findFirst({ where: { empresaId: "e1" } })).proximoNumero).toBe(1);
    expect(plug.chamadas).toHaveLength(0);
  });

  it("a nota soma o que a venda cobra: desconto dos produtos e linha com o total digitado, pelo orçamento e pela receita", async () => {
    logar("u1", "e1");
    await prisma.orcamento.create({ data: { id: "orcD", empresaId: "e1", clienteId: "c1", codigo: "ORC-D", nome: "Com desconto", criadoPorId: "u1", status: "APROVADO", tokenPublico: "tok-D", descontoProdutos: 79.56 } });
    await prisma.orcamentoProduto.createMany({ data: [
      { orcamentoId: "orcD", produtoId: "pComp", descricao: "Compressor rotativo (fictício)", quantidade: 2, valorUnitario: 2189.9, valorTotal: 4379.8, ordem: 0 },
      { orcamentoId: "orcD", produtoId: "pTubo", descricao: "Tubo de cobre 1/4 (fictício)", quantidade: 3, valorUnitario: 33.33, valorTotal: 100, ordem: 1 },
    ] });
    await prisma.contaReceber.create({ data: { id: "crD", empresaId: "e1", clienteId: "c1", numero: "REC-D", descricao: "Venda com desconto (fictícia)", valor: 4400.24, orcamentoId: "orcD" } });
    for (const origem of [{ tipo: "ORCAMENTO", id: "orcD" }, { tipo: "RECEITA", id: "crD" }]) {
      const { corpo } = await pedirProposta({ origem });
      expect(corpo.itens.map((i: any) => i.valorTotal)).toEqual([4379.8, 100]);
      expect(corpo.valores).toMatchObject({ valorProdutos: 4479.8, valorDesconto: 79.56, valorTotal: 4400.24 });
      expect(corpo.avisos).toEqual([]); // nada de "a nota não bate com a receita"
      // Quem apaga o desconto na tela manda zero
      expect((await pedirProposta({ origem, valorDesconto: 0 })).corpo.valores.valorTotal).toBe(4479.8);
    }
  });

  it("desconto em %: a nota desconta o valor em R$, e não o número digitado", async () => {
    logar("u1", "e1");
    await prisma.orcamento.update({ where: { id: "orcD" }, data: { descontoProdutos: 3.37, tipoDescontoProdutos: "PERCENTUAL" } });
    for (const origem of [{ tipo: "ORCAMENTO", id: "orcD" }, { tipo: "RECEITA", id: "crD" }]) {
      expect((await pedirProposta({ origem })).corpo.valores).toMatchObject({ valorProdutos: 4479.8, valorDesconto: 150.97, valorTotal: 4328.83 });
    }
  });

  let notaOrc: string;
  it("emitir: número 1 da série, corpo com série e número nossos, NF-e ligada no emitente; a origem não emite duas vezes", async () => {
    logar("u1", "e1");
    const { status, corpo } = await emitir({ origem: ORC, valorFrete: 47, transporte: { modalidadeFrete: 0, transpNome: "Transportes Exemplo (fictícia)" } });
    expect(status).toBe(201);
    expect(corpo.nota).toMatchObject({ status: "PROCESSANDO", serie: 1, numero: 1, plugnotasId: "pn-1" });
    notaOrc = corpo.nota.id;
    expect(plug.chamadas.map((c) => `${c.metodo} ${c.caminho}`)).toEqual(["PATCH /empresa/12345678000190", "POST /nfe"]);
    expect(plug.chamadas.every((c) => c.token === "token-sandbox-teste")).toBe(true);
    const enviado = plug.chamadas[1].json[0];
    expect(enviado).toMatchObject({ idIntegracao: notaOrc, serie: 1, numero: "1", natureza: "Venda a não contribuinte", consumidorFinal: true,
      destinatario: { cpfCnpj: "11222333000181", email: "financeiro@exemplo.com.br", indicadorInscricaoEstadual: 9 },
      transporte: { modalidadeFrete: "0", transportador: { nome: "Transportes Exemplo (fictícia)" } } });
    expect(enviado.itens.reduce((s: number, i: any) => s + Math.round((i.valorFrete ?? 0) * 100), 0)).toBe(4700);
    expect(enviado.pagamentos).toEqual([{ meio: "99", descricaoMeio: "A combinar", valor: 2000 }]);
    const gravada = await prisma.notaFiscalProduto.findUnique({ where: { id: notaOrc }, include: { itens: true, eventos: true } });
    expect(gravada).toMatchObject({ orcamentoId: "orc1", clienteId: "c1", emitidaPorId: "u1", ambiente: "HOMOLOGACAO" });
    expect(gravada.itens).toHaveLength(2);
    expect(gravada.eventos.map((e: any) => e.status)).toEqual(expect.arrayContaining(["ENVIANDO", "PROCESSANDO"]));

    const de_novo = await emitir({ origem: ORC });
    expect(de_novo.status).toBe(409);
  });

  it("consultar: CONCLUIDO grava chave, protocolo e data de autorização; o histórico registra", async () => {
    logar("u1", "e1");
    plug.respostas["GET /nfe/pn-1/resumo"] = { status: 200, corpo: [{ id: "pn-1", status: "CONCLUIDO", chave: "35261212345678000190550010000000011000000017", protocolo: "135260000000001", dataAutorizacao: "22/12/2026" }] };
    const { status, corpo } = await consultar(notaOrc);
    expect(status).toBe(200);
    expect(corpo.nota).toMatchObject({ status: "CONCLUIDO", chave: "35261212345678000190550010000000011000000017", protocolo: "135260000000001" });
    // O dia de Brasília: consultada no próprio dia 22 depois das 21 h, a hora da consulta já é dia 23 em UTC
    expect(chaveDiaBR(corpo.nota.autorizadaEm)).toBe("2026-12-22");
    expect(await prisma.notaFiscalProdutoEvento.count({ where: { notaId: notaOrc, tipo: "STATUS", status: "CONCLUIDO" } })).toBe(1);
    // emitida não consulta de novo
    plug.chamadas = [];
    await consultar(notaOrc);
    expect(plug.chamadas).toHaveLength(0);
  });

  it("recusa = com falha e motivo legível; reenviar usa o MESMO número e um idIntegracao novo", async () => {
    logar("u1", "e1");
    plug.respostas["POST /nfe"] = { status: 400, corpo: { error: { message: "Falha na validação do JSON de NFe", data: { fields: { "destinatario.endereco.cep": "Inválido" } } } } };
    const r = await emitir({ origem: { tipo: "RECEITA", id: "cr1" }, linhas: [{ produtoId: "pTubo", quantidade: 10, valorUnitario: 30 }] });
    expect(r.status).toBe(201);
    expect(r.corpo.nota).toMatchObject({ status: "REJEITADO", numero: 2 });
    expect(r.corpo.nota.motivo).toMatch(/destinatario\.endereco\.cep/);
    const id = r.corpo.nota.id;
    expect(plug.chamadas.find((c) => c.metodo === "POST")!.json[0]).toMatchObject({ idIntegracao: id, pagamentos: [{ meio: "17", valor: 300 }] });

    // a origem com nota com falha não emite outra (o número dela ficaria pulado): vai de novo
    const outra = await emitir({ origem: { tipo: "RECEITA", id: "cr1" }, linhas: [{ produtoId: "pTubo", quantidade: 10, valorUnitario: 30 }] });
    expect(outra.status).toBe(409);
    expect(outra.corpo.erro).toMatch(/com falha: envie de novo/);
    const p = await pedirProposta({ origem: { tipo: "RECEITA", id: "cr1" } });
    expect(p.corpo.notaExistente).toMatchObject({ id, status: "REJEITADO", numero: 2 });

    plug.respostas = {};
    plug.chamadas = [];
    // sem corpo: os produtos, o frete e a transportadora ficam como estavam na nota
    const de_novo = await reenviarNota(id);
    expect(de_novo.status).toBe(200);
    expect(de_novo.corpo.nota).toMatchObject({ status: "PROCESSANDO", numero: 2, tentativa: 1 });
    expect(plug.chamadas.find((c) => c.metodo === "POST")!.json[0]).toMatchObject({ idIntegracao: `${id}-1`, numero: "2", pagamentos: [{ meio: "17", valor: 300 }] });
    expect((await prisma.nfeSerie.findFirst({ where: { empresaId: "e1" } })).proximoNumero).toBe(3);
    // só a nota com falha vai de novo
    expect((await reenviarNota(id)).status).toBe(409);
  });

  it("sem resposta: fica em transmissão; a consulta pelo nosso id que não acha devolve para com falha", async () => {
    logar("u1", "e1");
    plug.respostas["POST /nfe"] = "rede";
    const r = await emitir({ origem: { tipo: "RECEITA", id: "cr2" }, linhas: [{ produtoId: "pTubo", quantidade: 2, valorUnitario: 25.5 }] });
    expect(r.corpo.nota).toMatchObject({ status: "ENVIANDO", numero: 3, plugnotasId: null });
    const id = r.corpo.nota.id;
    plug.respostas[`GET /nfe/12345678000190/${id}/resumo`] = { status: 404, corpo: { error: { message: "Nota não encontrada. Atualize a página." } } };
    const c = await consultar(id);
    expect(c.corpo.nota).toMatchObject({ status: "REJEITADO", motivo: "O PlugNotas não recebeu a nota. Envie de novo." });
  });

  it("Enviar de novo mantém o texto editado, até vazio e na 2ª vez; sem edição, acompanha a natureza de agora", async () => {
    logar("u1", "e1");
    const REGRA = "Documento emitido por ME ou EPP optante pelo Simples Nacional.";
    const falha = { status: 400, corpo: { error: { message: "Falha na validação do JSON de NFe" } } };
    const enviado = () => plug.chamadas.filter((c) => c.metodo === "POST").at(-1)!.json[0].informacoesComplementares;
    const recusada = async (n: number, info?: string) => {
      const id = `crT${n}`;
      await prisma.contaReceber.create({ data: { id, empresaId: "e1", clienteId: "c1", numero: `REC-T${n}`, descricao: "Venda (fictícia)", valor: 30 } });
      plug.respostas["POST /nfe"] = falha;
      return (await emitir({ origem: { tipo: "RECEITA", id }, linhas: [{ produtoId: "pTubo", quantidade: 1, valorUnitario: 30 }], informacoesComplementares: info })).corpo.nota.id as string;
    };
    const editada = await recusada(1, "Entregar no portão 2."), primeira = enviado();
    const vazia = await recusada(2, ""), padrao = await recusada(3);
    expect(primeira).toContain("Entregar no portão 2.");
    await prisma.naturezaOperacao.updateMany({ where: { empresaId: "e1" }, data: { informacoesComplementares: "Texto novo da natureza." } });
    // 1º reenvio recusado de novo, 2º aceito: o texto não se perde nem se repete
    await reenviarNota(editada);
    expect(enviado()).toBe(primeira);
    plug.respostas = {};
    await reenviarNota(editada);
    expect(enviado()).toBe(primeira);
    await reenviarNota(vazia);
    expect(enviado()).toBe(REGRA);
    await reenviarNota(padrao);
    expect(enviado()).toBe(`Texto novo da natureza. ${REGRA}`);
    await prisma.naturezaOperacao.updateMany({ where: { empresaId: "e1" }, data: { informacoesComplementares: null } });
  });

  it("ISOLAMENTO: a empresa B não vê a proposta nem a nota da A", async () => {
    logar("u2", "e2");
    expect((await pedirProposta({ origem: ORC })).status).toBe(404);
    expect((await consultar(notaOrc)).status).toBe(404);
    expect((await reenviarNota(notaOrc)).status).toBe(404);
    const lista = await colecao.GET(req("/api/fiscal/nfe?origem=ORCAMENTO&id=orc1"));
    expect((await lista.json()).notas).toEqual([]);
  });

  describe("caçada NF-e", () => {
    beforeAll(async () => {
      await prisma.orcamento.createMany({ data: ["orcN1", "orcN2", "orcN3"].map((id, i) => ({
        id, empresaId: "e1", clienteId: "c1", codigo: `ORC-N${i + 1}`, nome: `Caçada ${i + 1}`, criadoPorId: "u1", status: "APROVADO", tokenPublico: `tok-${id}`,
      })) });
      await prisma.orcamentoProduto.createMany({ data: ["orcN1", "orcN2", "orcN3"].map((orcamentoId) => (
        { orcamentoId, produtoId: "pTubo", descricao: "Tubo de cobre 1/4 (fictício)", quantidade: 4, valorUnitario: 25, valorTotal: 100, ordem: 0 }
      )) });
      await prisma.contaReceber.createMany({ data: [
        { id: "crN1", empresaId: "e1", clienteId: "c1", numero: "REC-N1", descricao: "Venda do ORC-N1 (fictícia)", valor: 100, orcamentoId: "orcN1" },
        { id: "crN2", empresaId: "e1", clienteId: "c1", numero: "REC-N2", descricao: "Venda do ORC-N2 (fictícia)", valor: 100, orcamentoId: "orcN2" },
        { id: "crN3", empresaId: "e1", clienteId: "c1", numero: "REC-N3", descricao: "Venda avulsa (fictícia)", valor: 51 },
      ] });
    });

    it("N-1: a nota da receita que veio do orçamento ocupa o orçamento, e a do orçamento ocupa a receita", async () => {
      logar("u1", "e1");
      // pela receita primeiro: o orçamento não emite a segunda nota com os mesmos produtos
      expect((await emitir({ origem: { tipo: "RECEITA", id: "crN1" } })).status).toBe(201);
      const peloOrcamento = await emitir({ origem: { tipo: "ORCAMENTO", id: "orcN1" } });
      expect(peloOrcamento.status).toBe(409);
      expect(await prisma.notaFiscalProduto.count({ where: { orcamentoId: "orcN1" } })).toBe(1);
      // e a lista do orçamento mostra a nota que saiu pela receita
      expect((await (await colecao.GET(req("/api/fiscal/nfe?origem=ORCAMENTO&id=orcN1"))).json()).notas).toHaveLength(1);
      // pelo orçamento primeiro: a receita dele não emite outra
      expect((await emitir({ origem: { tipo: "ORCAMENTO", id: "orcN2" } })).status).toBe(201);
      expect((await emitir({ origem: { tipo: "RECEITA", id: "crN2" } })).status).toBe(409);
      expect(await prisma.notaFiscalProduto.count({ where: { orcamentoId: "orcN2" } })).toBe(1);
    });

    it("N-2: duas emissões juntas da mesma origem gastam um número só; dois reenvios juntos mandam uma vez", async () => {
      logar("u1", "e1");
      const antes = (await prisma.nfeSerie.findFirst({ where: { empresaId: "e1" } })).proximoNumero;
      const rs = await Promise.all([1, 2].map(() => emitir({ origem: { tipo: "ORCAMENTO", id: "orcN3" } })));
      expect(rs.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(await prisma.notaFiscalProduto.count({ where: { orcamentoId: "orcN3" } })).toBe(1);
      expect((await prisma.nfeSerie.findFirst({ where: { empresaId: "e1" } })).proximoNumero).toBe(antes + 1);

      // a nota com falha: dois "Enviar de novo" juntos
      const nota = rs.find((r) => r.status === 201)!.corpo.nota;
      await prisma.notaFiscalProduto.update({ where: { id: nota.id }, data: { status: "REJEITADO", motivo: "Rejeição de teste" } });
      plug.chamadas = [];
      const rr = await Promise.all([1, 2].map(() => reenviarNota(nota.id)));
      expect(rr.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(plug.chamadas.filter((c) => c.metodo === "POST" && c.caminho === "/nfe")).toHaveLength(1);
    });

    it("N-3: com o módulo Financeiro desligado, a NF-e não sai pela API", async () => {
      logar("u1", "e1");
      const { esquecerModulos } = await import("@/lib/modulos/servidor");
      await prisma.empresaModulo.create({ data: { empresaId: "e1", modulo: "financeiro", ativo: false } });
      esquecerModulos("e1");
      try {
        const linhas = [{ produtoId: "pTubo", quantidade: 2, valorUnitario: 25.5 }];
        expect((await emitir({ origem: { tipo: "RECEITA", id: "crN3" }, linhas })).status).toBe(403);
        expect((await pedirProposta({ origem: { tipo: "RECEITA", id: "crN3" } })).status).toBe(403);
        expect(plug.chamadas.filter((c) => c.metodo === "POST")).toHaveLength(0);
      } finally {
        await prisma.empresaModulo.deleteMany({ where: { empresaId: "e1", modulo: "financeiro" } });
        esquecerModulos("e1");
      }
      // religado, a mesma receita emite
      expect((await emitir({ origem: { tipo: "RECEITA", id: "crN3" }, linhas: [{ produtoId: "pTubo", quantidade: 2, valorUnitario: 25.5 }] })).status).toBe(201);
    });

    it("N-6: no CSV, o número da nota sai inteiro; só o valor leva os centavos", async () => {
      logar("u1", "e1");
      const exportar = await import("@/app/api/fiscal/nfe/exportar/route");
      const { NextRequest } = await import("next/server");
      const r = await exportar.GET(new NextRequest("http://localhost/api/fiscal/nfe/exportar?formato=csv&periodo=todos"));
      const csv = new TextDecoder().decode(await r.arrayBuffer());
      const linhas = csv.split(/\r?\n/).slice(1).filter(Boolean).map((l) => l.split(";").map((c) => c.replace(/^"|"$/g, "")));
      expect(linhas.length, csv.slice(0, 400)).toBeGreaterThan(0);
      for (const l of linhas.filter((x) => x.length > 8)) {
        expect(l[1]).toMatch(/^\d+$/); // antes "1,00"
        expect(l[8]).toMatch(/^\d+,\d{2}$/);
      }
    });
  });
});
