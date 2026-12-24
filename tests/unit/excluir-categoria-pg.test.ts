/**
 * Auditoria do Conta Azul, linhas 271, 272, 282 e 286, com o Prisma real num PostgreSQL real, pelas rotas de verdade:
 *  - Alterar e excluir categoria: contas (com o rateio), repetições, contrato, nota, fornecedor, despesa de campo e regra
 *    da conciliação passam para a nova; valor e baixa não mudam; a antiga sai; a outra empresa não muda;
 *  - a padrão de uma operação, a do outro lado, a inativa e a de outra empresa recusam, sem mudar nada;
 *  - o rateio que perderia a divisão por centro recusa e diz qual conta;
 *  - sem Configurações › gerenciar, 403;
 *  - centro de custo: código opcional, sem repetir, com busca e ordenação; a lista conta receitas, despesas e contratos.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/excluir-categoria-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_exc_categoria_pg_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });
const logar = (permissoes: Permissoes = permissoesTotais()) => { sessao.atual = { user: { id: "u1", name: "Ana", email: "a@x.com", empresaId: "e1", role: "OPERADOR", permissoes, tecnicoId: null } }; };

async function excluir(id: string, novaId?: string) {
  const mod = await import("@/app/api/categorias-financeiras/plano/[id]/excluir/route");
  const url = `http://localhost/api/categorias-financeiras/plano/${id}/excluir`, ctx = { params: Promise.resolve({ id }) };
  const res: Response | undefined = novaId === undefined ? await mod.GET(new NextRequest(url), ctx)
    : await mod.POST(new NextRequest(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ novaId }) }), ctx);
  return { status: res!.status, json: await res!.json() };
}
async function centros(metodo: "GET" | "POST" | "PATCH", corpo?: unknown, id?: string, consulta = "") {
  const mod: any = id ? await import("@/app/api/cadastros/[entidade]/[id]/route") : await import("@/app/api/cadastros/[entidade]/route");
  const res = await mod[metodo](new NextRequest(`http://localhost/api/cadastros/centros-custo${id ? `/${id}` : ""}${consulta}`, { method: metodo, ...(corpo ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) } : {}) }),
    { params: Promise.resolve({ entidade: "centros-custo", ...(id ? { id } : {}) }) });
  return { status: res.status as number, json: await res.json() };
}

describe.skipIf(!URL_PG)("Alterar e excluir categoria; código do centro (PostgreSQL real)", () => {
  let prisma: any;
  const receber = (id: string, valor: number, categoriaId: string, extra: object = {}) =>
    prisma.contaReceber.create({ data: { id, empresaId: "e1", clienteId: "c1", numero: `CR-${id}`, descricao: id, valor, categoriaId, ...extra } });
  const pagar = (id: string, valorTotal: number, categoriaId: string, extra: object = {}) =>
    prisma.contaPagar.create({ data: { id, empresaId: "e1", numero: `CP-${id}`, descricao: id, fornecedor: "Fornecedor", valorTotal, saldoRestante: valorTotal, dataVencimento: new Date("2027-01-10"), categoriaId, ...extra } });
  const linhas = (empresaId: string, itens: [string, number, number, [string, number, number][]][]) => ({ rateios: { create: itens.map(([categoriaId, valor, percentual, cs], ordem) => ({ empresaId, categoriaId, valor, percentual, ordem, centros: { create: cs.map(([centroCustoId, v, p]) => ({ empresaId, centroCustoId, valor: v, percentual: p })) } })) } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital Santa Luzia", cpfCnpj: "11222333000181" } });
    const cat = (id: string, tipo: string | null, x: object = {}) => ({ id, empresaId: "e1", nome: `Cat ${id}`, tipo, ...x });
    await prisma.categoriaFinanceira.createMany({ data: [
      cat("rv", "RECEITA"), cat("rn", "RECEITA"), cat("rx", "RECEITA"), cat("dv", "DESPESA"), cat("dn", "DESPESA"), cat("dx", "DESPESA"),
      cat("padrao", "RECEITA"), cat("inativa", "RECEITA", { ativo: false }), cat("presa", "RECEITA"), cat("soRegra", "DESPESA"), { id: "daOutra", empresaId: "e2", nome: "Da outra", tipo: "RECEITA" },
    ] });
    await prisma.categoriaPadrao.create({ data: { empresaId: "e1", operacao: "JUROS_RECEBIDOS", categoriaId: "padrao" } });
    await prisma.centroCusto.createMany({ data: [{ id: "k1", empresaId: "e1", nome: "Obra" }, { id: "k2", empresaId: "e1", nome: "Frota" }] });
    logar();
  }, 180_000);
  afterAll(async () => { if (prisma) { await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma.$disconnect(); } });

  it("271: tudo o que usa a categoria passa para a nova, com o rateio junto, e ela sai", async () => {
    await receber("r1", 100, "rv", { categoria: "Cat rv", status: "RECEBIDO", valorRecebido: 100 });
    await receber("r2", 100, "rv", { categoria: "Cat rv", ...linhas("e1", [["rv", 60, 60, [["k1", 60, 100]]], ["rn", 30, 30, [["k2", 30, 100]]], ["rx", 10, 10, []]]) });
    await receber("r3", 100, "rx", { categoria: "Cat rx", ...linhas("e1", [["rx", 70, 70, []], ["rv", 30, 30, []]]) });
    await receber("r4", 50, "rv", { categoria: "Cat rv", ...linhas("e1", [["rv", 30, 60, []], ["rn", 20, 40, []]]) });
    await prisma.contaReceberRecorrencia.create({ data: { id: "rr", empresaId: "e1", clienteId: "c1", descricao: "Aluguel", valor: 10, categoriaId: "rv", rateio: [{ categoriaId: "rv", percentual: 60, centros: [] }, { categoriaId: "rx", percentual: 40, centros: [] }], diaVencimento: 5, primeiroVencimento: new Date("2027-01-05"), competenciaInicial: new Date("2027-01-01"), ocorrencias: 2 } });
    await prisma.conciliacaoAutomacao.create({ data: { empresaId: "e1", texto: "PIX", tipo: "ENTRADA", categoriaId: "rv" } });

    const antes = await excluir("rv");
    expect(antes.json).toMatchObject({ operacoes: [], uso: { contasReceber: 4, recorrenciasReceber: 1, automacoes: 1 } });
    const r = await excluir("rv", "rn");
    expect(r).toMatchObject({ status: 200, json: { nova: "Cat rn", movidos: { contasReceber: 4 } } });

    expect(await prisma.categoriaFinanceira.count({ where: { id: "rv" } })).toBe(0);
    expect(await prisma.contaReceber.findUnique({ where: { id: "r1" }, select: { categoriaId: true, categoria: true, status: true } })).toEqual({ categoriaId: "rn", categoria: "Cat rn", status: "RECEBIDO" });
    const r2 = await prisma.contaReceberRateio.findMany({ where: { contaReceberId: "r2" }, orderBy: { ordem: "asc" }, include: { centros: { orderBy: { centroCustoId: "asc" } } } });
    expect(r2.map((x: any) => [x.categoriaId, Number(x.valor), Number(x.percentual), x.centros.map((c: any) => [c.centroCustoId, Number(c.valor)])])).toEqual([["rn", 90, 90, [["k1", 60], ["k2", 30]]], ["rx", 10, 10, []]]);
    expect(await prisma.contaReceber.findUnique({ where: { id: "r2" }, select: { categoriaId: true, centroCustoId: true } })).toEqual({ categoriaId: "rn", centroCustoId: "k1" });
    expect((await prisma.contaReceberRateio.findMany({ where: { contaReceberId: "r3" }, orderBy: { ordem: "asc" } })).map((x: any) => x.categoriaId)).toEqual(["rx", "rn"]);
    expect((await prisma.contaReceber.findUnique({ where: { id: "r3" } })).categoriaId).toBe("rx");
    // Só as duas categorias: a conta deixa de ter rateio
    expect(await prisma.contaReceberRateio.count({ where: { contaReceberId: "r4" } })).toBe(0);
    expect((await prisma.contaReceber.findUnique({ where: { id: "r4" } })).categoriaId).toBe("rn");
    const regra = await prisma.contaReceberRecorrencia.findUnique({ where: { id: "rr" } });
    expect([regra.categoriaId, regra.rateio.map((l: any) => l.categoriaId)]).toEqual(["rn", ["rn", "rx"]]);
    expect((await prisma.conciliacaoAutomacao.findFirst()).categoriaId).toBe("rn");
    expect((await prisma.empresaEvento.findFirst({ where: { empresaId: "e1" }, orderBy: { criadoEm: "desc" } }))).toBeTruthy();
  });

  it("a venda e a compra ainda sem conta seguram a categoria e passam para a nova na troca", async () => {
    await prisma.categoriaFinanceira.createMany({ data: [
      { id: "vendaV", empresaId: "e1", nome: "Só na venda", tipo: "RECEITA" }, { id: "compraV", empresaId: "e1", nome: "Só na compra", tipo: "DESPESA" }] });
    const orc = { empresaId: "e1", clienteId: "c1", criadoPorId: "u1", totalGeral: 100, categoriaId: "vendaV" };
    await prisma.orcamento.create({ data: { ...orc, id: "o1", codigo: "ORC-1", nome: "Troca de split", tokenPublico: "tk-o1" } });
    await prisma.pedidoCompraInterno.create({ data: { id: "pc1", empresaId: "e1", numero: "PC-1", solicitanteId: "u1", categoriaId: "compraV" } });
    expect((await excluir("vendaV")).json.uso).toMatchObject({ orcamentos: 1, contasReceber: 0 });
    expect((await excluir("compraV")).json.uso).toMatchObject({ compras: 1, contasPagar: 0 });
    // Excluir direto: em uso, só inativa. Antes ela saía de vez e a venda ficava sem categoria
    const { excluirCategoria } = await import("@/lib/financeiro/plano-categorias-server");
    expect([await excluirCategoria("e1", "vendaV", "u1"), await excluirCategoria("e1", "compraV", "u1")]).toEqual(["inativada", "inativada"]);
    expect((await prisma.orcamento.findUnique({ where: { id: "o1" } })).categoriaId).toBe("vendaV");
    expect((await excluir("vendaV", "rn")).status).toBe(200);
    expect((await excluir("compraV", "dn")).status).toBe(200);
    expect((await prisma.orcamento.findUnique({ where: { id: "o1" } })).categoriaId).toBe("rn");
    expect((await prisma.pedidoCompraInterno.findUnique({ where: { id: "pc1" } })).categoriaId).toBe("dn");
    expect(await prisma.categoriaFinanceira.count({ where: { id: { in: ["vendaV", "compraV"] } } })).toBe(0);
  });

  it("271: na despesa, o fornecedor, a nota e a despesa de campo vão junto; a categoria só no rateio de uma regra também conta como uso", async () => {
    await pagar("p1", 80, "dv", linhas("e1", [["dv", 50, 62.5, []], ["dn", 20, 25, []], ["dx", 10, 12.5, []]]));
    await pagar("p2", 15, "dv");
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Frio Peças", categoriaPadraoId: "dv" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", despesasCampoCategorias: { COMBUSTIVEL: "dv", PEDAGIO: "dx" } } });
    await prisma.contaPagarRecorrencia.create({ data: { id: "pr", empresaId: "e1", descricao: "Aluguel", favorecidoNome: "Imobiliária", valor: 100, categoriaId: "dx", diaVencimento: 5, inicioAno: 2027, inicioMes: 1, rateio: [{ categoriaId: "dx", valor: 60, percentual: 60, centros: [] }, { categoriaId: "soRegra", valor: 40, percentual: 40, centros: [] }] } });
    expect((await excluir("soRegra")).json.uso.recorrenciasPagar).toBe(1);
    expect((await excluir("dv", "dn")).status).toBe(200);
    expect((await prisma.contaPagarRateio.findMany({ where: { contaPagarId: "p1" }, orderBy: { ordem: "asc" } })).map((x: any) => [x.categoriaId, Number(x.valor)])).toEqual([["dn", 70], ["dx", 10]]);
    expect((await prisma.contaPagar.findMany({ where: { id: { in: ["p1", "p2"] } } })).map((x: any) => x.categoriaId)).toEqual(["dn", "dn"]);
    expect((await prisma.fornecedor.findUnique({ where: { id: "f1" } })).categoriaPadraoId).toBe("dn");
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e1" } })).despesasCampoCategorias).toEqual({ COMBUSTIVEL: "dn", PEDAGIO: "dx" });
    expect((await excluir("soRegra", "dn")).status).toBe(200);
    expect((await prisma.contaPagarRecorrencia.findUnique({ where: { id: "pr" } })).rateio.map((l: any) => l.categoriaId)).toEqual(["dx", "dn"]);
  });

  it("272 e recusas: padrão de operação, outro lado, inativa, outra empresa e a mesma; nada muda", async () => {
    expect((await excluir("padrao")).json.operacoes).toEqual(["Juros recebidos"]);
    const p = await excluir("padrao", "rn");
    expect(p.status).toBe(409);
    expect(p.json.erro).toContain("Juros recebidos");
    for (const nova of ["dn", "inativa", "daOutra", "rx"]) expect((await excluir("rx", nova)).status, nova).toBe(400);
    expect((await excluir("daOutra")).status).toBe(404);
    expect((await excluir("daOutra", "rn")).status).toBe(404);
    expect(await prisma.categoriaFinanceira.count({ where: { id: { in: ["padrao", "rx", "daOutra"] } } })).toBe(3);
  });

  it("o rateio que perderia a divisão por centro recusa, com o número da conta, e nada muda", async () => {
    await receber("solta", 10, "presa");
    await receber("junto", 100, "presa", linhas("e1", [["presa", 60, 60, [["k1", 60, 100]]], ["rn", 40, 40, []]]));
    const r = await excluir("presa", "rn");
    expect(r.status).toBe(409);
    expect(r.json.erro).toContain("CR-junto");
    expect((await prisma.contaReceber.findUnique({ where: { id: "solta" } })).categoriaId).toBe("presa");
  });

  it("lançamento em mês fechado: recusa, diz o mês e nada muda; reaberto, troca", async () => {
    await prisma.categoriaFinanceira.create({ data: { id: "fechada", empresaId: "e1", nome: "Cat fechada", tipo: "DESPESA" } });
    await pagar("pf", 80, "fechada", { dataCompetencia: new Date("2026-02-10") });
    await pagar("pa", 20, "fechada", { dataCompetencia: new Date("2027-01-10") });
    const ato = (acao: string, criadoEm: string) => prisma.financeiroFechamento.create({ data: { empresaId: "e1", competencia: "2026-02", acao, usuarioId: "u1", usuarioNome: "Ana", criadoEm: new Date(criadoEm) } });
    await ato("FECHAR", "2026-03-05");
    const r = await excluir("fechada", "dx");
    expect([r.status, r.json.erro]).toEqual([409, expect.stringMatching(/fevereiro.*fechado/i)]);
    expect(await prisma.contaPagar.count({ where: { categoriaId: "fechada" } })).toBe(2);
    await ato("REABRIR", "2026-03-06");
    expect((await excluir("fechada", "dx")).status).toBe(200);
    expect(await prisma.contaPagar.count({ where: { id: { in: ["pf", "pa"] }, categoriaId: "dx" } })).toBe(2);
  });

  it("sem Configurações › gerenciar: 403", async () => {
    logar({ financeiro: { ver: true, contasReceber: true, fluxoCaixa: true } } as unknown as Permissoes);
    expect((await excluir("presa", "rx")).status).toBe(403);
    expect((await excluir("presa")).status).toBe(403);
    logar();
  });

  it("282 e 286: código do centro (opcional, sem repetir, busca, ordem) e o uso com receitas, despesas e contratos", async () => {
    const novo = await centros("POST", { codigo: " 10.2 ", nome: "Contratos PMOC" });
    expect(novo.json).toMatchObject({ nome: "Contratos PMOC", codigo: "10.2" });
    expect((await centros("POST", { nome: "Sem código" })).json.codigo).toBeNull();
    const rep = await centros("POST", { codigo: "10.2", nome: "Outro" });
    expect([rep.status, Object.keys(rep.json.campos)]).toEqual([409, ["codigo"]]);
    expect((await centros("PATCH", { codigo: "10.2" }, "k1")).status).toBe(409);
    expect((await centros("PATCH", { codigo: "05" }, "k1")).json.codigo).toBe("05");
    expect((await centros("GET", undefined, undefined, "?pagina=1&por=25&q=10.2")).json.itens.map((c: any) => c.nome)).toEqual(["Contratos PMOC"]);
    await pagar("p9", 9, "dn", { centroCustoId: "k1" });
    const lista = (await centros("GET", undefined, undefined, "?pagina=1&por=25&ordem=codigo")).json.itens;
    expect(lista.map((c: any) => c.codigo).slice(0, 2)).toEqual(["05", "10.2"]);
    // r2 usa o k1 na conta e o k2 só no rateio; junto usa o k1 só no rateio
    expect(lista.find((c: any) => c.id === "k1").uso).toEqual({ receitas: 2, despesas: 1, contratos: 0 });
    expect(lista.find((c: any) => c.id === "k2").uso).toEqual({ receitas: 1, despesas: 0, contratos: 0 });
  });
});
