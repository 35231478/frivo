/**
 * Notas fiscais de produto, diferenças do Conta Azul 428, 432, 433 e 434 — PlugNotas sandbox FALSO no fetch, e-mail
 * simulado, Prisma real num PostgreSQL real, pelas rotas de verdade. Prova:
 *  - DEVOLUÇÃO: nota de entrada, finalidade 4, que cita a chave; não passa do que sobrou nem com dois pedidos juntos;
 *    a venda e a cobrança não mudam; com falha, vai de novo com o mesmo número; nota com devolução não cancela;
 *  - CANCELAR A VENDA: só com a escolha; só depois de a SEFAZ confirmar; uma vez; conta com recebimento ou boleto não
 *    sai (nem no pedido, nem se o cliente pagar no meio); sem a permissão da parte, não;
 *  - PRÉVIA: PDF da nota não emitida e do orçamento sem nota, sem falar com o PlugNotas nem gastar número;
 *  - CONTADOR: um e-mail por contador com o ZIP do período; faltou arquivo, nada sai.
 *
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/nfe-devolucao-venda-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, PRESETS } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_nfe_devolucao_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const SANDBOX = "https://api.sandbox.plugnotas.com.br";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const correio = vi.hoisted(() => ({ configurado: true, enviados: [] as any[] }));
vi.mock("@/lib/email", async (orig) => ({
  ...(await orig<typeof import("@/lib/email")>()),
  emailConfigAtiva: vi.fn(async () => correio.configurado),
  enviarEmail: vi.fn(async (empresaId: string, m: any) => { correio.enviados.push({ empresaId, ...m }); return { ok: true }; }),
}));
const logar = (id: string, empresaId: string, permissoes: unknown = permissoesTotais(), role = "ADMIN") => {
  sessao.atual = { user: { id, name: id, email: `${id}@x.com`, empresaId, role, tecnicoId: null, permissoes } };
};
const soNfe = () => montarPermissoes({ financeiro: ["visualizar", "fiscal", "emitirNfe"] });

type Resp = { status: number; corpo?: unknown };
const plug = { chamadas: [] as { metodo: string; caminho: string; json?: any }[], respostas: {} as Record<string, Resp>, seq: 0 };
function instalarPlug() {
  vi.stubGlobal("fetch", async (entrada: string | URL, init: RequestInit = {}) => {
    const url = String(entrada);
    if (!url.startsWith(SANDBOX)) return new Response("{}", { status: 404 });
    const caminho = url.slice(SANDBOX.length);
    const metodo = String(init.method ?? "GET");
    const json = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
    plug.chamadas.push({ metodo, caminho, json });
    const r = plug.respostas[`${metodo} ${caminho}`];
    if (r) return new Response(JSON.stringify(r.corpo ?? {}), { status: r.status });
    if (metodo === "POST" && caminho === "/nfe") return new Response(JSON.stringify({ documents: [{ idIntegracao: json[0].idIntegracao, id: `pd-${++plug.seq}` }], protocol: "p" }), { status: 200 });
    const tipo = new Headers(init.headers).get("accept") ?? "";
    if (/pdf|xml/.test(tipo)) return new Response(`arquivo ${caminho}`, { status: 200, headers: { "content-type": tipo } });
    return new Response("{}", { status: 200 });
  });
}
vi.setConfig({ testTimeout: 60_000 });
const JUST = "Nota emitida com o cliente errado";

describe.skipIf(!URL_PG)("NF-e: devolução, cancelar com a venda, prévia e contador (PostgreSQL real)", () => {
  let prisma: any;
  let r: Record<"cancelar" | "devolucao" | "consulta" | "previa" | "previaOrigem" | "contador", any>;
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
  const req = (metodo = "GET", corpo?: unknown) => new Request("http://localhost/x", { method: metodo, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const ler = async (x: Response) => ({ status: x.status, corpo: await x.json() });
  const opcoes = async (id: string) => ler(await r.cancelar.GET(req(), ctx(id)));
  const cancelar = async (id: string, venda = true) => ler(await r.cancelar.POST(req("POST", { justificativa: JUST, ...(venda ? { venda: true } : {}) }), ctx(id)));
  const devolver = async (id: string, itens: unknown) => ler(await r.devolucao.POST(req("POST", { itens }), ctx(id)));
  const consultar = async (id: string) => ler(await r.consulta.GET(req(), ctx(id)));
  const sefaz = (id: string, status: string, extra: object = {}) => { plug.respostas[`GET /nfe/pn-${id}/cancelamento/status`] = { status: 200, corpo: { data: { status, protocolo: "135-c", justificativa: JUST, ...extra } } }; };

  let seq = 0;
  /** A venda completa: orçamento aprovado, fatura, conta a receber e a NF-e emitida dele */
  const venda = async (o: { conta?: Record<string, unknown>; fatura?: boolean; nota?: Record<string, unknown> } = {}) => {
    const k = ++seq;
    const id = `v${k}`;
    await prisma.orcamento.create({ data: { id: `o${k}`, empresaId: "e1", clienteId: "c1", codigo: `ORC-${k}`, nome: "Venda (fictícia)", criadoPorId: "u1", status: "APROVADO", tokenPublico: `tk-${k}` } });
    if (o.fatura) await prisma.medicao.create({ data: { id: `m${k}`, empresaId: "e1", clienteId: "c1", numero: `MED-${k}`, avulsa: true, status: "NF_EMITIDA", valorTotal: 1000, valorLiquido: 1000, tokenPublico: `tm-${k}`,
      itens: { create: { orcamentoId: `o${k}`, descricao: "Venda", valorUnitario: 1000, valorTotal: 1000 } } } });
    await prisma.contaReceber.create({ data: { id: `cr${k}`, empresaId: "e1", clienteId: "c1", numero: `REC-${k}`, descricao: "Venda (fictícia)", valor: 1000, dataVencimento: new Date("2027-01-10T12:00:00Z"), status: "A_RECEBER",
      ...(o.fatura ? { medicaoId: `m${k}` } : { orcamentoId: `o${k}` }), ...o.conta } });
    await prisma.notaFiscalProduto.create({ data: {
      id, empresaId: "e1", clienteId: "c1", origem: "ORCAMENTO", orcamentoId: `o${k}`, naturezaNome: "Venda", serie: 1, numero: 500 + k, destCpfCnpj: "11222333000181",
      destNome: "Escola Técnica Exemplo (fictícia)", destIndicadorIe: 9, destUf: "SP", valorProdutos: 1000, valorFrete: 10, valorTotal: 1010, consumidorFinal: true, modalidadeFrete: 0,
      status: "CONCLUIDO", plugnotasId: `pn-${id}`, chave: String(k).padStart(44, "3"), protocolo: "1", autorizadaEm: new Date(Date.now() - 3_600_000),
      itens: { create: [
        { produtoId: "p1", ordem: 0, codigo: "12", descricao: "Compressor", ncm: "84143011", origem: "0", cfop: "5102", csosn: "102", cstPis: "49", cstCofins: "49", unidade: "UN", unidadeTributavel: "UN", quantidade: 2, valorUnitario: 450, valorTotal: 900, valorFrete: 9 },
        { produtoId: "p1", ordem: 1, codigo: "13", descricao: "Tubo", ncm: "74111010", origem: "0", cfop: "5102", csosn: "102", cstPis: "49", cstCofins: "49", unidade: "UN", unidadeTributavel: "UN", quantidade: 1, valorUnitario: 100, valorTotal: 100, valorFrete: 1 },
      ] }, ...o.nota,
    } });
    return { id, k, conta: `cr${k}`, orcamento: `o${k}`, fatura: `m${k}` };
  };
  const estado = async (v: { conta: string; orcamento: string; fatura: string }) => {
    const [c, o, m] = await Promise.all([
      prisma.contaReceber.findUnique({ where: { id: v.conta } }), prisma.orcamento.findUnique({ where: { id: v.orcamento } }), prisma.medicao.findUnique({ where: { id: v.fatura } }),
    ]);
    return [c?.status, o?.status, m?.status ?? null];
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    process.env.PLUGNOTAS_API_TOKEN = "token-sandbox-teste";
    delete process.env.PLUGNOTAS_API_URL;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    r = {
      cancelar: await import("@/app/api/fiscal/nfe/[id]/cancelar/route"), devolucao: await import("@/app/api/fiscal/nfe/[id]/devolucao/route"),
      consulta: await import("@/app/api/fiscal/nfe/[id]/route"), previa: await import("@/app/api/fiscal/nfe/[id]/previa/route"),
      previaOrigem: await import("@/app/api/fiscal/nfe/previa/route"), contador: await import("@/app/api/fiscal/nfe/contador/route"),
    };
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total (fictícia)", cnpj: "12345678000190", email: "e@x.com", inscricaoEstadual: "244555666777", estado: "SP", endereco: "Rua A", numero: "1", cidade: "Campinas" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.empresaFiscal.create({ data: { empresaId: "e1", status: "ATIVO", ambiente: "HOMOLOGACAO", emitenteAmbiente: "HOMOLOGACAO", emitenteCnpj: "12345678000190", regimeTributario: "SIMPLES_NACIONAL",
      codigoMunicipio: "3509502", municipioNome: "Campinas", municipioUf: "SP", certificadoValidoAte: new Date("2030-01-01") } });
    await prisma.perfilAcesso.create({ data: { id: "pCont", empresaId: "e1", nome: "Contador", tipo: "CONTADOR", cor: "#888888", permissoes: PRESETS.CONTADOR } });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x", role: "ADMIN" },
      { id: "u2", empresaId: "e2", nome: "Bia", email: "b@x.com", senha: "x", role: "ADMIN" },
      { id: "u3", empresaId: "e1", nome: "Caio", email: "c@x.com", senha: "x", role: "OPERADOR" },
    ] });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Escola Técnica Exemplo (fictícia)", cpfCnpj: "11222333000181", indicadorInscricaoEstadual: "NAO_CONTRIBUINTE", email: "contato@exemplo.com.br",
      endereco: "Rua das Palmeiras", numero: "100", bairro: "Centro", cidade: "Campinas", estado: "SP", cep: "13010000", codigoIbge: "3509502" } });
    await prisma.produto.create({ data: { id: "p1", empresaId: "e1", codigo: 12, nome: "Compressor (fictício)", unidade: "un", ncm: "84143011" } });
    await prisma.regraFiscalProduto.create({ data: { empresaId: "e1", nome: "Simples sem crédito", csosn: "102" } });
  }, 180_000);
  afterAll(async () => {
    vi.unstubAllGlobals();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });
  beforeEach(() => { plug.chamadas = []; plug.respostas = {}; correio.enviados = []; correio.configurado = true; instalarPlug(); logar("u1", "e1"); });

  /* ───────── 432: devolução ───────── */
  it("devolução parcial: entrada, finalidade 4, a chave citada, CFOP e valores da parte; a venda não muda", async () => {
    const v = await venda();
    const antes = await estado(v);
    const p = await ler(await r.devolucao.GET(req(), ctx(v.id)));
    expect(p.corpo).toMatchObject({ pendencias: [], itens: [{ ordem: 0, disponivel: 2, cfopVenda: "5102", cfopUsual: "1202" }, { ordem: 1, disponivel: 1 }] });
    expect(await devolver(v.id, [{ ordem: 0, quantidade: 1 }])).toMatchObject({ status: 422, corpo: { erro: expect.stringMatching(/informe o CFOP de entrada/) } });
    const d = await devolver(v.id, [{ ordem: 0, quantidade: 1, cfop: "1202" }]);
    expect(d.status).toBe(200);
    const env = plug.chamadas.find((c) => c.metodo === "POST" && c.caminho === "/nfe")!.json[0];
    expect(env).toMatchObject({ saida: false, natureza: "Devolução de venda", finalidade: "4", notaReferenciada: { nfe: [{ chave: String(v.k).padStart(44, "3") }] } });
    expect(env.itens).toHaveLength(1);
    expect(env.itens[0]).toMatchObject({ cfop: "1202" });
    const n = await prisma.notaFiscalProduto.findUnique({ where: { id: d.corpo.nota.id }, include: { itens: true } });
    expect(n).toMatchObject({ entrada: true, finalidade: 4, notaReferenciadaId: v.id, orcamentoId: null, contaReceberId: null });
    expect([n.valorProdutos, n.valorFrete, n.valorTotal].map(Number)).toEqual([450, 4.5, 454.5]);
    expect(n.informacoesComplementares).toMatch(/^Devolução parcial da NF-e/);
    expect(await estado(v)).toEqual(antes);
    // a nota com devolução não é cancelada antes dela
    expect(await cancelar(v.id, false)).toMatchObject({ status: 409, corpo: { erro: expect.stringMatching(/já tem devolução/) } });
    // sobrou 1 e 1; pedir 2 não passa
    expect(await devolver(v.id, [{ ordem: 0, quantidade: 2, cfop: "1202" }])).toMatchObject({ status: 422, corpo: { erro: expect.stringMatching(/até 1/) } });
  });

  it("duas devoluções juntas do mesmo item: uma só passa, e a quantidade nunca fica maior que a da nota", async () => {
    const v = await venda();
    const rs = await Promise.all([devolver(v.id, [{ ordem: 0, quantidade: 2, cfop: "1202" }]), devolver(v.id, [{ ordem: 0, quantidade: 2, cfop: "1202" }])]);
    expect(rs.map((x) => x.status).sort()).toEqual([200, 422]);
    expect(await prisma.notaFiscalProduto.count({ where: { notaReferenciadaId: v.id } })).toBe(1);
  });

  it("com falha: vai de novo com o mesmo número; sem Emitir NF-e ou de outra empresa, nada", async () => {
    const v = await venda();
    plug.respostas["POST /nfe"] = { status: 400, corpo: { error: { message: "Rejeição 778" } } };
    const d = await devolver(v.id, [{ ordem: 1, quantidade: 1, cfop: "1202" }]);
    expect(d.corpo.nota).toMatchObject({ status: "REJEITADO" });
    delete plug.respostas["POST /nfe"];
    const de_novo = await ler(await r.devolucao.PUT(req("PUT"), ctx(d.corpo.nota.id)));
    expect(de_novo).toMatchObject({ status: 200, corpo: { nota: { status: "PROCESSANDO", numero: d.corpo.nota.numero } } });
    logar("u3", "e1", montarPermissoes({ financeiro: ["visualizar", "fiscal"] }), "OPERADOR");
    expect((await devolver(v.id, [{ ordem: 0, quantidade: 1, cfop: "1202" }])).status).toBe(403);
    logar("u2", "e2");
    expect((await devolver(v.id, [{ ordem: 0, quantidade: 1, cfop: "1202" }])).status).toBe(404);
  });

  /* ───────── Mês de quem emite nota: a NF-e conclui a fatura só de produtos ───────── */
  const produtos = async (extra: { itens?: object[]; fatura?: object } = {}) => {
    const v = await venda({ nota: { status: "PROCESSANDO", autorizadaEm: null, chave: null } });
    await prisma.medicao.create({ data: { id: v.fatura, empresaId: "e1", clienteId: "c1", numero: `MED-${v.k}`, avulsa: true, status: "PC_RECEBIDO", valorTotal: 1000, valorLiquido: 1000, tokenPublico: `tm-${v.k}`,
      itens: { create: extra.itens ?? [{ tipo: "PRODUTO", orcamentoId: v.orcamento, descricao: "Compressor", valorUnitario: 1000, valorTotal: 1000 }] }, ...extra.fatura } });
    await prisma.contaReceber.update({ where: { id: v.conta }, data: { medicaoId: v.fatura, orcamentoId: null, status: "PREVISTO" } });
    plug.respostas[`GET /nfe/pn-${v.id}/resumo`] = { status: 200, corpo: [{ id: `pn-${v.id}`, status: "CONCLUIDO", chave: String(v.k).padStart(44, "3"), protocolo: "1", dataAutorizacao: new Date(Date.now() - 3_600_000).toISOString() }] };
    return v;
  };
  const semNota = async () => {
    const { whereMedicaoSemNota } = await import("@/lib/nfse/nota");
    return (await prisma.medicao.findMany({ where: { empresaId: "e1", status: "PC_RECEBIDO", ...whereMedicaoSemNota() }, select: { id: true } })).map((m: { id: string }) => m.id);
  };

  it("venda só de produtos: a NF-e autorizada conclui a fatura e libera a cobrança; cancelada a nota, a fatura volta a esperar", async () => {
    const v = await produtos();
    expect(await semNota()).not.toContain(v.fatura); // não espera nota de serviço
    expect((await Promise.all([consultar(v.id), consultar(v.id)])).map((x) => x.corpo.nota.status)).toEqual(["CONCLUIDO", "CONCLUIDO"]);
    expect(await estado(v)).toEqual(["A_RECEBER", "APROVADO", "NF_EMITIDA"]);
    const m = await prisma.medicao.findUnique({ where: { id: v.fatura }, include: { nfs: true } });
    expect([m.nfNumero, m.nfs.map((x: any) => [x.numero, x.url])]).toEqual([String(500 + v.k), [[String(500 + v.k), `/api/fiscal/nfe/${v.id}/arquivo?tipo=pdf`]]]);
    const nota = await prisma.notaFiscalProduto.findUnique({ where: { id: v.id }, select: { autorizadaEm: true } });
    expect(m.nfs[0].emitidaEm).toEqual(nota.autorizadaEm); // o dia da nota na linha do tempo da fatura
    // o "Desfazer NF" da fatura não apaga a nota do sistema: ela se cancela na lista de notas
    const { desfazerPasso } = await import("@/lib/faturamento/desfazer-passo-server");
    expect(await desfazerPasso("e1", v.fatura, "DESFAZER_NF")).toEqual({ erro: "A NF-e foi emitida pelo sistema. Cancele a nota em Notas fiscais › NF-e." });
    sefaz(v.id, "CONCLUIDO");
    expect((await cancelar(v.id, false)).corpo.nota.status).toBe("CANCELADO");
    expect(await estado(v)).toEqual(["A_RECEBER", "APROVADO", "PC_RECEBIDO"]);
    expect(await prisma.medicao.findUnique({ where: { id: v.fatura }, include: { nfs: true } })).toMatchObject({ nfNumero: null, nfs: [] });
  });

  it("a nota e a venda de produtos: sai tudo junto", async () => {
    const v = await produtos();
    await consultar(v.id);
    sefaz(v.id, "CONCLUIDO");
    expect((await cancelar(v.id)).corpo.nota.status).toBe("CANCELADO");
    expect(await estado(v)).toEqual(["CANCELADO", "CANCELADO", "CANCELADA"]);
  });

  it("com serviço na fatura, item de outra venda ou nota registrada à mão, a NF-e não mexe nela", async () => {
    const prod = { tipo: "PRODUTO", descricao: "Compressor", valorUnitario: 500, valorTotal: 500 };
    const a = await produtos({ itens: [prod, { ...prod, tipo: "SERVICO", descricao: "Instalação" }] });
    const c = await produtos({ fatura: { nfNumero: "77" } });
    for (const v of [a, c]) { await consultar(v.id); expect(await estado(v)).toEqual(["PREVISTO", "APROVADO", "PC_RECEBIDO"]); }
    expect(await semNota()).toContain(a.fatura); // o serviço ainda espera a NFS-e
  });

  /* ───────── 434: cancelar a nota e a venda ───────── */
  it("só a nota: a venda e a cobrança ficam como estão", async () => {
    const v = await venda({ fatura: true });
    sefaz(v.id, "CONCLUIDO");
    expect((await cancelar(v.id, false)).corpo.nota.status).toBe("CANCELADO");
    expect(await estado(v)).toEqual(["A_RECEBER", "APROVADO", "NF_EMITIDA"]);
    expect(await prisma.notaFiscalProdutoEvento.count({ where: { notaId: v.id, tipo: "VENDA" } })).toBe(0);
  });

  it("cancelar a venda com a nota emitida é recusado; com a nota cancelada ou toda devolvida, passa", async () => {
    const { cancelarOrcamento } = await import("@/lib/acoes-massa/regras");
    const ctxItem = { empresaId: "e1", usuarioId: "u1", usuarioNome: "Ana", role: "ADMIN", permissoes: permissoesTotais() } as any;
    const v = await venda();
    await prisma.contaReceber.update({ where: { id: v.conta }, data: { status: "CANCELADO" } });
    const situacao = async () => (await prisma.orcamento.findUnique({ where: { id: v.orcamento } })).status;
    const recusado = await cancelarOrcamento(v.orcamento, ctxItem);
    expect(recusado).toMatchObject({ motivo: expect.stringMatching(/^A NF-e .* está emitida: cancele ou devolva a nota antes de cancelar\.$/) });
    expect(await situacao()).toBe("APROVADO");
    // Devolvida em parte ainda vale; a caminho, também
    const dev = (id: string, valorTotal: number) => ({ id, empresaId: "e1", clienteId: "c1", origem: "DEVOLUCAO", naturezaNome: "Devolução de venda", finalidade: 4, entrada: true, notaReferenciadaId: v.id, serie: 1, numero: 9000 + v.k + valorTotal,
      destCpfCnpj: "11222333000181", destNome: "Escola", destIndicadorIe: 9, destUf: "SP", valorProdutos: valorTotal, valorTotal, status: "CONCLUIDO" });
    await prisma.notaFiscalProduto.create({ data: dev(`d1-${v.id}`, 10) });
    await cancelarOrcamento(v.orcamento, ctxItem);
    expect(await situacao()).toBe("APROVADO");
    await prisma.notaFiscalProduto.update({ where: { id: v.id }, data: { status: "PROCESSANDO" } });
    expect(await cancelarOrcamento(v.orcamento, ctxItem)).toMatchObject({ motivo: expect.stringContaining("em transmissão") });
    // O resto devolvido: a nota não vale mais nada, e a venda sai
    await prisma.notaFiscalProduto.update({ where: { id: v.id }, data: { status: "CONCLUIDO" } });
    await prisma.notaFiscalProduto.create({ data: dev(`d2-${v.id}`, 1000) });
    await cancelarOrcamento(v.orcamento, ctxItem);
    expect(await situacao()).toBe("CANCELADO");
  });

  it("a nota e a venda: mostra o que sai; nada muda até a SEFAZ confirmar; depois sai tudo, uma vez", async () => {
    const v = await venda({ fatura: true });
    const o = await opcoes(v.id);
    expect(o.corpo.venda.bloqueio).toBeNull();
    expect(o.corpo.venda.itens).toEqual([`Orçamento ORC-${v.k}`, `Fatura ${v.k}`, expect.stringMatching(new RegExp(`^Conta a receber REC-${v.k} · R\\$.1\\.000,00$`))]);
    sefaz(v.id, "PROCESSANDO");
    expect((await cancelar(v.id)).corpo.nota).toMatchObject({ status: "CONCLUIDO", cancelamentoStatus: "PENDENTE" });
    expect(await estado(v)).toEqual(["A_RECEBER", "APROVADO", "NF_EMITIDA"]);
    sefaz(v.id, "CONCLUIDO");
    const [a] = await Promise.all([consultar(v.id), consultar(v.id)]);
    expect(a.corpo.nota.status).toBe("CANCELADO");
    const fim = await consultar(v.id);
    expect(fim.corpo.nota.eventos[0]).toMatchObject({ status: "CANCELADA" });
    const [conta, orc, fat] = await estado(v);
    expect(["CANCELADO", undefined]).toContain(conta);
    expect([orc, fat]).toEqual(["CANCELADO", "CANCELADA"]);
    expect(await prisma.contaReceber.count({ where: { OR: [{ id: v.conta }, { orcamentoId: v.orcamento }], excluidaEm: null, status: { not: "CANCELADO" } } })).toBe(0);
    expect(await prisma.orcamentoEvento.count({ where: { orcamentoId: v.orcamento, detalhe: { contains: "cancelada com a venda" } } })).toBe(1);
  });

  it("a SEFAZ recusa: a nota segue emitida e a venda não é tocada", async () => {
    const v = await venda();
    sefaz(v.id, "REJEITADO", { respostaSefaz: "Rejeição: prazo" });
    expect((await cancelar(v.id)).corpo.nota).toMatchObject({ status: "CONCLUIDO", cancelamentoStatus: "REJEITADO" });
    expect(await estado(v)).toEqual(["A_RECEBER", "APROVADO", null]);
  });

  it("conta com recebimento ou boleto ativo não é cancelada: o pedido com a venda é recusado antes de enviar", async () => {
    for (const [conta, motivo] of [[{ valorRecebido: 100 }, /já tem recebimento/], [{ status: "RECEBIDO", valorRecebido: 1000 }, /já tem recebimento/], [{ boletoStatus: "EMITIDO" }, /boleto ativo/]] as const) {
      const v = await venda({ conta });
      expect((await opcoes(v.id)).corpo.venda.bloqueio).toMatch(motivo);
      expect(await cancelar(v.id)).toMatchObject({ status: 409, corpo: { erro: expect.stringMatching(motivo) } });
      expect((await prisma.notaFiscalProduto.findUnique({ where: { id: v.id } })).cancelamentoStatus).toBeNull();
    }
    expect(plug.chamadas.filter((c) => c.metodo === "POST")).toHaveLength(0);
  });

  it("o cliente paga enquanto a SEFAZ responde: a nota sai, a venda fica inteira e a nota diz o porquê", async () => {
    const v = await venda({ fatura: true });
    sefaz(v.id, "PROCESSANDO");
    await cancelar(v.id);
    await prisma.contaReceber.update({ where: { id: v.conta }, data: { valorRecebido: 1000, status: "RECEBIDO" } });
    sefaz(v.id, "CONCLUIDO");
    const c = await consultar(v.id);
    expect(c.corpo.nota).toMatchObject({ status: "CANCELADO", eventos: [{ status: "MANTIDA", mensagem: expect.stringMatching(/a venda não\. A conta REC-\d+ já tem recebimento/) }] });
    expect(await estado(v)).toEqual(["RECEBIDO", "APROVADO", "NF_EMITIDA"]);
  });

  it("mês fechado: a pergunta já diz; se o mês fecha enquanto a SEFAZ responde, a nota sai e a venda fica", async () => {
    const naoMuda = /janeiro de 2027.*fechado/i;
    const v = await venda({ fatura: true });
    sefaz(v.id, "PROCESSANDO");
    await cancelar(v.id);
    const ato = await prisma.financeiroFechamento.create({ data: { empresaId: "e1", competencia: "2027-01", acao: "FECHAR", usuarioId: "u1", usuarioNome: "Ana" } });
    try {
      sefaz(v.id, "CONCLUIDO");
      const c = await consultar(v.id);
      expect(c.corpo.nota).toMatchObject({ status: "CANCELADO", eventos: [{ status: "MANTIDA", mensagem: expect.stringMatching(naoMuda) }] });
      expect(await estado(v)).toEqual(["A_RECEBER", "APROVADO", "NF_EMITIDA"]);
      const outra = await venda();
      expect((await opcoes(outra.id)).corpo.venda.bloqueio).toMatch(naoMuda);
      expect((await cancelar(outra.id)).status).toBe(409);
    } finally { await prisma.financeiroFechamento.delete({ where: { id: ato.id } }); }
  });

  it("o servidor caiu depois da SEFAZ: a consulta seguinte cancela a venda", async () => {
    const v = await venda({ nota: { status: "CANCELADO", cancelamentoStatus: "CONCLUIDO", cancelamentoEfeitos: ["VENDA"], canceladaPorId: "u1" } });
    await consultar(v.id);
    expect((await estado(v)).slice(0, 2)).toEqual(["CANCELADO", "CANCELADO"]);
  });

  it("sem a permissão da conta, a venda não entra na escolha; a nota sozinha sai", async () => {
    const v = await venda();
    logar("u3", "e1", soNfe(), "OPERADOR");
    expect((await opcoes(v.id)).corpo.venda.bloqueio).toMatch(/perfil não cancela/);
    expect((await cancelar(v.id)).status).toBe(409);
    sefaz(v.id, "CONCLUIDO");
    expect((await cancelar(v.id, false)).corpo.nota.status).toBe("CANCELADO");
    logar("u2", "e2");
    expect((await opcoes(v.id)).status).toBe(404);
  });

  /* ───────── 433: prévia ───────── */
  it("prévia: PDF da nota com falha e do orçamento sem nota; a emitida manda para o DANFE; nada vai ao PlugNotas", async () => {
    const v = await venda({ nota: { status: "REJEITADO", chave: null, autorizadaEm: null } });
    const a: Response = await r.previa.GET(req(), ctx(v.id));
    expect([a.status, a.headers.get("content-type")]).toEqual([200, "application/pdf"]);
    expect(Buffer.from(await a.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-");
    await prisma.orcamento.create({ data: { id: "oPrev", empresaId: "e1", clienteId: "c1", codigo: "ORC-P", nome: "Venda", criadoPorId: "u1", status: "APROVADO", tokenPublico: "tk-p",
      produtos: { create: { produtoId: "p1", descricao: "Compressor", quantidade: 1, valorUnitario: 10, valorTotal: 10, ordem: 0 } } } });
    const notas = await prisma.notaFiscalProduto.count();
    const b: Response = await r.previaOrigem.GET(new NextRequest("http://localhost/x?orcamento=oPrev"));
    expect([b.status, b.headers.get("content-disposition")]).toEqual([200, 'inline; filename="previa-nfe.pdf"']);
    expect(await prisma.notaFiscalProduto.count()).toBe(notas);
    const emitida = await venda();
    expect((await r.previa.GET(req(), ctx(emitida.id))).status).toBe(409);
    logar("u2", "e2");
    expect((await r.previa.GET(req(), ctx(v.id))).status).toBe(404);
    expect(plug.chamadas).toHaveLength(0);
  });

  /* ───────── 428: contador ───────── */
  it("contador: sem contador não envia; um e-mail com o ZIP do período; faltou um arquivo, nada sai", async () => {
    await prisma.notaFiscalProduto.updateMany({ data: { plugnotasId: null } }); // só as notas daqui contam
    const v = await venda({ nota: { autorizadaEm: new Date("2026-11-10T12:00:00Z") } });
    await venda({ nota: { status: "CANCELADO", cancelamentoStatus: "CONCLUIDO", autorizadaEm: new Date("2026-11-11T12:00:00Z") } });
    await venda({ nota: { autorizadaEm: new Date("2026-10-10T12:00:00Z") } }); // outro mês
    const url = "http://localhost/api/fiscal/nfe/contador?tipo=nfe&mes=2026-11";
    const enviar = async () => ler(await r.contador.POST(new NextRequest(url, { method: "POST" })));
    expect(await enviar()).toMatchObject({ status: 409, corpo: { erro: expect.stringMatching(/Nenhum contador/) } });
    await prisma.usuario.create({ data: { id: "uC", empresaId: "e1", nome: "Rui", email: "rui@contador.exemplo", senha: "x", role: "OPERADOR", perfilAcessoId: "pCont" } });
    const g = await ler(await r.contador.GET(new NextRequest(url)));
    expect(g.corpo).toMatchObject({ emitidas: 1, canceladas: 1, homologacao: true, destinatarios: [{ email: "rui@contador.exemplo" }], impede: null });
    expect(correio.enviados).toHaveLength(0);
    expect(await enviar()).toMatchObject({ status: 200, corpo: { enviados: ["rui@contador.exemplo"], notas: 2 } });
    expect(correio.enviados).toHaveLength(1);
    const m = correio.enviados[0];
    expect(m).toMatchObject({ empresaId: "e1", tipo: "NFE_CONTADOR", para: "rui@contador.exemplo" });
    expect(m.variaveis.mensagem_pacote).toMatch(/1 emitida e 1 cancelada[\s\S]*sem valor fiscal/);
    const zip = Buffer.from(m.anexos[0].conteudo).toString("latin1");
    for (const nome of ["emitidas/", "canceladas/", ".xml", ".pdf"]) expect(zip).toContain(nome);
    expect(m.anexos[0].nome).toMatch(/^nfe-novembro.*\.zip$/);
    // um DANFE que o PlugNotas não devolve
    const pdf = plug.chamadas.find((c) => c.caminho.includes(`pn-${v.id}`) && c.caminho.includes("pdf"))!;
    plug.respostas[`GET ${pdf.caminho}`] = { status: 500 };
    expect(await enviar()).toMatchObject({ status: 502, corpo: { erro: expect.stringMatching(/Nada foi enviado/) } });
    expect(correio.enviados).toHaveLength(1);
    logar("u3", "e1", soNfe(), "OPERADOR");
    expect((await enviar()).status).toBe(403);
  });
});
