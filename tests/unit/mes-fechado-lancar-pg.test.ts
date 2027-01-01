/**
 * MÊS FECHADO: o lançamento novo pela tela e pela planilha entra, como no Conta Azul. PostgreSQL real e rotas reais.
 * "Agora" é 15/03/2026; fevereiro é fechado à mão.
 *  - com o aviso visto (`mesesFechadosVistos`): entra em aberto, com rateio, parcelada, repetida e já paga em mês aberto;
 *  - já paga ou recebida com data dentro do mês fechado: recusada, e nada fica gravado;
 *  - o que entrou não muda mais: valor, categoria, competência, cancelar e excluir continuam recusados;
 *  - a folha e os outros módulos continuam recusados;
 *  - a planilha avisa na conferência e grava; a linha já baixada com data no mês fechado é erro;
 *  - Fechamento do mês mostra o que entrou depois, até o pacote ser enviado de novo ou o mês ser reaberto.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_mes_lancar_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/email", () => ({ enviarConfirmacaoPagamento: vi.fn(async () => {}) }));

const logar = (id: "uA" | "uB" | "uC" = "uA") => {
  const permissoes = permissoesTotais();
  if (id === "uC") permissoes.financeiro.fecharMes = false;
  sessao.atual = { user: { id, name: { uA: "Ana", uB: "Beto", uC: "Caio" }[id], email: `${id}@x.com`, empresaId: id === "uB" ? "e2" : "e1", role: "OPERADOR", permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, corpo?: unknown, id?: string, url = "http://localhost/api/x") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const res: Response = await mod[metodo](
    new NextRequest(url, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) }),
    { params: Promise.resolve({ id }) },
  );
  return { status: res.status, json: await res.json().catch(() => null) };
}
const fechar = (acao: "FECHAR" | "REABRIR", mes = "2026-02", motivo?: string) => chamar("contador/fechamento", "POST", { mes, acao, motivo });
const FEV = "Fevereiro de 2026 está fechado: nada muda nessa competência. Para alterar, reabra em Fechamento do mês.";
const FEV_BAIXA = "Fevereiro de 2026 está fechado: pagamento e recebimento não entram com data desse mês. Para usar a data, reabra em Fechamento do mês.";
const chave = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;
vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("lançar em mês fechado (PostgreSQL real)", () => {
  let prisma: any;
  const receita = (extra: Record<string, unknown> = {}) => chamar("contas-receber", "POST", { clienteId: sessao.atual.user.empresaId === "e2" ? "c2" : "c1", descricao: "Manutenção", valor: 1000, dataVencimento: "2026-02-20", ...extra });
  const despesa = (extra: Record<string, unknown> = {}) => chamar("contas-pagar", "POST", { fornecedorId: "f1", descricao: "Peças", valorTotal: 500, dataVencimento: "2026-02-10", categoriaId: "catD", ...extra });
  const retrato = async () => JSON.stringify([
    await prisma.contaReceber.findMany({ orderBy: { id: "asc" } }), await prisma.contaPagar.findMany({ orderBy: { id: "asc" } }),
    await prisma.contaReceberRecebimento.findMany({ orderBy: { id: "asc" } }), await prisma.pagamentoContaPagar.findMany({ orderBy: { id: "asc" } }),
    await prisma.contaReceberEvento.count(), await prisma.contaPagarEvento.count(),
  ]);
  /** Recusada com o motivo, e nada gravado */
  const recusa = async (fn: () => Promise<{ status: number; json: any }>, erro = FEV) => {
    const antes = await retrato();
    const r = await fn();
    expect([r.status, r.json]).toEqual([409, expect.objectContaining({ erro })]);
    expect(await retrato()).toBe(antes);
  };
  const ids: Record<string, string> = {};
  /** O banco grava a criação com a hora dele: a conta recém-criada passa para a hora do teste */
  const noRelogio = async () => {
    for (const t of ["contaReceber", "contaPagar"]) await prisma[t].updateMany({ where: { criadoEm: { gt: new Date("2026-06-01") } }, data: { criadoEm: new Date() } });
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: [["uA", "e1", "Ana"], ["uC", "e1", "Caio"], ["uB", "e2", "Beto"]].map(([id, empresaId, nome]) => ({ id, empresaId, nome, email: `${id}@x.com`, senha: "x" })) });
    await prisma.cliente.createMany({ data: [["c1", "e1"], ["c2", "e2"]].map(([id, empresaId]) => ({ id, empresaId, nome: "Hospital", cpfCnpj: "11222333000181", cep: "74000000", endereco: "Rua 1", cidade: "Goiânia", estado: "GO" })) });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Friopeças" } });
    await prisma.contaBancaria.create({ data: { id: "cb1", empresaId: "e1", nome: "Banco" } });
    await prisma.categoriaFinanceira.createMany({ data: [{ id: "catD", empresaId: "e1", nome: "Peças", tipo: "DESPESA" }, { id: "catD2", empresaId: "e1", nome: "Ferramentas", tipo: "DESPESA" }, { id: "catF", empresaId: "e1", nome: "Salários", tipo: "DESPESA" }, { id: "catR", empresaId: "e1", nome: "Serviços", tipo: "RECEITA" }, { id: "catR2", empresaId: "e1", nome: "Produtos", tipo: "RECEITA" }] });
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-03-15T15:00:00.000Z"));
    logar();
    ids.antiga = (await receita({ descricao: "De antes" })).json.id;
    await noRelogio();
    vi.setSystemTime(new Date("2026-03-15T16:00:00.000Z"));
    expect((await fechar("FECHAR")).status).toBe(200);
    vi.setSystemTime(new Date("2026-03-15T17:00:00.000Z"));
  }, 240_000);

  afterAll(async () => {
    vi.useRealTimers();
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });
  const VISTO = { mesesFechadosVistos: ["2026-02"] };
  const doFechamento = async (mes = "2026-02") => { await noRelogio(); return (await chamar("contador/fechamento", "GET", undefined, undefined, `http://localhost/api/x?mes=${mes}`)).json; };
  /** Entrou, na competência pedida */
  const entrou = async (r: { status: number; json: any }) => {
    expect([r.status, r.json?.erro]).toEqual([201, undefined]);
    return r.json;
  };

  it("sem o aviso visto, ou com o aviso de outro mês, é recusado e nada fica gravado", async () => {
    await recusa(() => receita());
    await recusa(() => despesa({ mesesFechadosVistos: ["2026-01"] }));
    const r = await despesa({ mesesFechadosVistos: [] });
    expect(r.json).toMatchObject({ codigo: "MES_FECHADO", meses: ["2026-02"], lancamento: true });
  });

  it("com o aviso visto, a receita entra em aberto: à vista, com rateio, parcelada e repetida", async () => {
    ids.r = (await entrou(await receita({ dataCompetencia: "2026-02-20", dataVencimento: "2026-04-10", ...VISTO }))).id;
    const c = await prisma.contaReceber.findUnique({ where: { id: ids.r } });
    expect([c.status, chave(c.dataCompetencia), Number(c.valor)]).toEqual(["A_RECEBER", "2026-02-20", 1000]);
    ids.rateada = (await entrou(await receita({ descricao: "Rateada", dataCompetencia: "2026-02-20", rateio: [{ categoriaId: "catR", valor: 600, percentual: 60, centros: [] }, { categoriaId: "catR2", valor: 400, percentual: 40, centros: [] }], ...VISTO }))).id;
    const p = await entrou(await receita({ descricao: "Em três", dataCompetencia: "2026-02-20", parcelas: [{ vencimento: "2026-03-20", valor: 300 }, { vencimento: "2026-04-20", valor: 300 }, { vencimento: "2026-05-20", valor: 400 }], ...VISTO }));
    ids.parcelada = p.id;
    expect(p.parcelas).toHaveLength(3);
    const rep = await entrou(await receita({ descricao: "Mensal", dataCompetencia: "2026-02-20", repeticao: { unidade: "MES", passo: 1, ocorrencias: 3, primeiroVencimento: "2026-02-20" }, ...VISTO }));
    expect(rep.contas).toHaveLength(3);
  });

  it("com o aviso visto, a despesa entra em aberto: à vista, parcelada e repetida", async () => {
    ids.d = (await entrou(await despesa(VISTO))).id;
    const c = await prisma.contaPagar.findUnique({ where: { id: ids.d } });
    expect([c.status, chave(c.dataVencimento)]).toEqual(["PENDENTE", "2026-02-10"]);
    const p = await entrou(await despesa({ descricao: "Em duas", dataCompetencia: "2026-02-10", parcelas: [{ vencimento: "2026-02-10", valor: 250.5 }, { vencimento: "2026-03-10", valor: 249.5 }], ...VISTO }));
    expect(p.parcelas).toHaveLength(2);
    expect((await entrou(await despesa({ descricao: "Aluguel", dataCompetencia: "2026-02-10", repeticao: { unidade: "MES", passo: 1, ocorrencias: 2, primeiroVencimento: "2026-02-10" }, ...VISTO }))).contas).toHaveLength(2);
  });

  it("já paga ou recebida: em mês aberto entra; com data dentro do mês fechado é recusada", async () => {
    const paga = await entrou(await despesa({ descricao: "Paga", dataCompetencia: "2026-02-10", baixaEm: "2026-03-05", contaBancariaId: "cb1", ...VISTO }));
    const recebida = await entrou(await receita({ descricao: "Recebida", dataCompetencia: "2026-02-20", baixaEm: "2026-03-05", contaBancariaId: "cb1", ...VISTO }));
    expect((await prisma.contaPagar.findUnique({ where: { id: paga.id } })).status).toBe("PAGO_TOTAL");
    expect((await prisma.contaReceber.findUnique({ where: { id: recebida.id } })).status).toBe("RECEBIDO");
    await recusa(() => despesa({ dataCompetencia: "2026-02-10", baixaEm: "2026-02-27", contaBancariaId: "cb1", ...VISTO }), FEV_BAIXA);
    await recusa(() => receita({ dataCompetencia: "2026-02-20", baixaEm: "2026-02-27", contaBancariaId: "cb1", ...VISTO }), FEV_BAIXA);
  });

  it("o que entrou não muda mais: valor, categoria, competência, cancelar e excluir são recusados, mesmo com o aviso visto", async () => {
    await recusa(() => chamar("contas-receber/[id]", "PUT", { valor: 1100, ...VISTO }, ids.r));
    await recusa(() => chamar("contas-receber/[id]", "PUT", { categoriaId: "catR", ...VISTO }, ids.r));
    await recusa(() => chamar("contas-receber/[id]", "PUT", { dataCompetencia: "2026-03-01" }, ids.r));
    await recusa(() => chamar("contas-receber/[id]", "PUT", { status: "CANCELADO", motivoCancelamento: "Desistiu" }, ids.r));
    await recusa(() => chamar("contas-receber/[id]", "DELETE", { motivo: "Engano" }, ids.r));
    await recusa(() => chamar("contas-receber/[id]", "DELETE", { motivo: "Engano" }, ids.antiga));
    await recusa(() => chamar("contas-pagar/[id]", "PUT", { valorTotal: 510, ...VISTO }, ids.d));
    await recusa(() => chamar("contas-pagar/[id]", "PUT", { categoriaId: "catD2" }, ids.d));
    await recusa(() => chamar("contas-pagar/[id]", "DELETE", { motivo: "Engano" }, ids.d));
    // Parcelar divide a cobrança: o total e a competência do lançamento ficam os mesmos
    const outra = (await entrou(await receita({ descricao: "Parcelada depois", dataCompetencia: "2026-02-20", ...VISTO }))).id;
    expect((await chamar("contas-receber/[id]/parcelar", "POST", { parcelas: [{ vencimento: "2026-03-20", valor: 500 }, { vencimento: "2026-04-20", valor: 500 }] }, outra)).status).toBe(201);
    // Receber depois, em mês aberto, segue valendo
    expect((await chamar("contas-receber/[id]/recebimentos", "POST", { contaBancariaId: "cb1", valor: 100, data: "2026-03-10" }, ids.r)).status).toBe(201);
  });

  it("a conta que nasce de outro módulo, sem aviso na tela, continua recusada", async () => {
    const { criarDespesa } = await import("@/lib/financeiro/nova-despesa-server");
    const { criarReceita } = await import("@/lib/financeiro/nova-receita-server");
    const antes = await retrato();
    await expect(prisma.$transaction((tx: any) => criarDespesa(tx, { empresaId: "e1", entrada: { favorecido: "Ana", descricao: "Vale", valor: 10, dataVencimento: "2026-02-10" } as any }))).rejects.toThrow(FEV);
    await expect(prisma.$transaction((tx: any) => criarReceita(tx, { empresaId: "e1", entrada: { descricao: "Multa", valor: 10, dataVencimento: new Date("2026-02-10") } as any }))).rejects.toThrow(FEV);
    expect(await retrato()).toBe(antes);
  });

  it("a planilha avisa na conferência e grava; a linha já baixada no mês fechado é erro e nada entra", async () => {
    const enviar = async (linhas: string[][], etapa: string) => {
      const { gerarCsv } = await import("@/lib/folha/planilha");
      const fd = new FormData();
      fd.append("arquivo", new File([gerarCsv([["vencimento", "data_de_competencia", "data_da_baixa", "valor", "categoria", "descricao", "cliente_ou_fornecedor"], ...linhas])], "fevereiro.csv", { type: "text/csv" }));
      fd.append("etapa", etapa); fd.append("conta", "cb1");
      const res = await (await import("@/app/api/importacao/lancamentos/route")).POST(new NextRequest("http://localhost/x", { method: "POST", body: fd }));
      return { status: res.status, json: (await res.json()) as any };
    };
    const BOAS = [["20/04/2026", "18/02/2026", "", "310,50", "Serviços", "Planilha receita", "Hospital"], ["20/02/2026", "20/02/2026", "02/03/2026", "-90,25", "Peças", "Planilha despesa", "Friopeças"], ["20/03/2026", "20/03/2026", "", "-15,00", "Peças", "De março", "Friopeças"]];
    const p = await enviar(BOAS, "previa");
    expect([p.status, p.json.mesesFechados, p.json.resumo.erros, p.json.resumo.avisos]).toEqual([200, ["2026-02"], 0, 2]);
    const AVISO = "Fevereiro de 2026 está fechado: a linha muda o resultado do mês.";
    expect(p.json.linhas.map((l: any) => !!l.avisos?.includes(AVISO))).toEqual([true, true, false]);
    const antes = await retrato();
    const ruim = [...BOAS, ["20/02/2026", "20/02/2026", "25/02/2026", "-40,00", "Peças", "Paga em fevereiro", "Friopeças"]];
    const e = await enviar(ruim, "confirmar");
    expect([e.status, e.json.previa.linhas[3].status, e.json.previa.linhas[3].erros]).toEqual([400, "erro", [FEV_BAIXA]]);
    expect(await retrato()).toBe(antes);
    expect((await enviar(BOAS, "confirmar")).json).toMatchObject({ ok: true, receitas: 1, despesas: 2, baixados: 1 });
    const c = await prisma.contaReceber.findFirst({ where: { empresaId: "e1", descricao: "Planilha receita" } });
    expect(chave(c.dataCompetencia)).toBe("2026-02-18");
  });

  it("Fechamento do mês mostra o que entrou depois, com o valor do lançamento inteiro; a folha, só para quem pode", async () => {
    const { depois } = await doFechamento();
    expect(depois.map((l: any) => [l.descricao, l.tipo, l.valor]).sort()).toEqual([
      ["Aluguel", "DESPESA", 500], ["Em duas", "DESPESA", 500], ["Em três", "RECEITA", 1000], ["Manutenção", "RECEITA", 1000], ["Mensal", "RECEITA", 1000], ["Paga", "DESPESA", 500], ["Parcelada depois", "RECEITA", 1000],
      ["Peças", "DESPESA", 500], ["Planilha despesa", "DESPESA", 90.25], ["Planilha receita", "RECEITA", 310.5], ["Rateada", "RECEITA", 1000], ["Recebida", "RECEITA", 1000],
    ].sort());
    expect(depois.find((l: any) => l.descricao === "Manutenção")).toMatchObject({ pessoa: "Hospital", quem: "Ana", href: `/financeiro/contas-receber?conta=${ids.r}` });
    expect((await doFechamento("2026-01")).depois).toEqual([]);
    // A despesa de folha some para quem não vê folha
    await entrou(await despesa({ descricao: "Salário", categoriaId: "catF", ...VISTO }));
    expect((await doFechamento()).depois).toHaveLength(depois.length + 1);
    sessao.atual.user.permissoes.financeiro.folha = false;
    expect((await doFechamento()).depois?.map((l: any) => l.descricao)).not.toContain("Salário");
    logar("uB");
    expect((await doFechamento()).depois).toEqual([]);
    logar();
  });

  it("os juros e o desconto do pagamento não mudam o valor do lançamento na lista; estornar também não", async () => {
    logar();
    // À mão: 500 paga com 40 de juros e multa (sai 540); 300 paga com 20 de desconto (sai 280); 250,50 + 249,50 com 10 de juros na 1ª
    const juros = (await entrou(await despesa({ descricao: "Com juros", dataCompetencia: "2026-02-10", ...VISTO }))).id;
    const desconto = (await entrou(await despesa({ descricao: "Com desconto", valorTotal: 300, dataCompetencia: "2026-02-10", ...VISTO }))).id;
    await entrou(await despesa({ descricao: "Duas com juros", dataCompetencia: "2026-02-10", parcelas: [{ vencimento: "2026-02-10", valor: 250.5 }, { vencimento: "2026-03-10", valor: 249.5 }], ...VISTO }));
    const parcela = (await prisma.contaPagar.findFirst({ where: { descricao: { startsWith: "Duas com juros" }, valorTotal: 250.5 } })).id;
    const pagar = async (id: string, corpo: Record<string, unknown>) => {
      const r = await chamar("contas-pagar/[id]/pagamentos", "POST", { dataPagamento: "2026-03-05", contaBancariaId: "cb1", ...corpo }, id);
      expect([200, 201], JSON.stringify(r.json)).toContain(r.status);
    };
    await pagar(juros, { valor: 540, jurosMulta: 40 });
    await pagar(desconto, { valor: 280, desconto: 20 });
    await pagar(parcela, { valor: 260.5, jurosMulta: 10 });
    expect(Number((await prisma.contaPagar.findUnique({ where: { id: juros } })).valorTotal)).toBe(540); // o total da conta, sim, muda
    const valores = async () => Object.fromEntries((await doFechamento()).depois.filter((l: any) => /Com |com juros/.test(l.descricao)).map((l: any) => [l.descricao.replace(/ \(.*/, ""), l.valor]));
    expect(await valores()).toEqual({ "Com juros": 500, "Com desconto": 300, "Duas com juros": 500 });
    const e = await chamar("contas-pagar/[id]/pagamentos/estornar", "POST", { pagamentoId: (await prisma.pagamentoContaPagar.findFirst({ where: { contaPagarId: juros } })).id, motivo: "Pago em dobro" }, juros);
    expect(e.status, JSON.stringify(e.json)).toBe(200);
    expect(await valores()).toEqual({ "Com juros": 500, "Com desconto": 300, "Duas com juros": 500 });
  });

  it("os meses fechados para o aviso: só os da empresa, só para quem lança", async () => {
    const pedir = () => chamar("financeiro/meses-fechados", "GET");
    expect((await pedir()).json).toEqual({ meses: ["2026-02"] });
    logar("uB");
    expect((await pedir()).json).toEqual({ meses: [] });
    logar();
    sessao.atual.user.permissoes.financeiro.contasReceber = false; sessao.atual.user.permissoes.financeiro.fluxoCaixa = false;
    expect((await pedir()).status).toBe(403);
    logar();
  });

  /**
   * A conta à mão: cartão que fecha dia 5 e vence dia 12; as compras são de 25/02 (fechado) e caem na fatura de 12/03.
   * À vista 120,00 + 1ª de 3 de 100,00 (33,34) + paga em 05/03 60,00 = fatura de 213,34. Fevereiro ganha 120 + 100 + 60 = 280,00.
   */
  it("compra no cartão com data do mês fechado: entra na competência com o aviso, e a fatura de março paga sem mexer em fevereiro", async () => {
    await prisma.contaBancaria.create({ data: { id: "visa", empresaId: "e1", nome: "Visa", tipo: "CARTAO_CREDITO", contaPagamentoId: "cb1", diaFechamento: 5, diaVencimento: 12, saldoInicial: 0, saldoInicialEm: new Date("2026-01-01") } });
    const { faturasDaConta } = await import("@/lib/financeiro/fatura-cartao-server");
    const { competenciaDaEmpresa } = await import("@/lib/financeiro/competencia-server");
    const { conciliar, novoLancamento } = await import("@/lib/financeiro/conciliacao-server");
    const { lancarContaPagaDaDespesa } = await import("@/lib/financeiro/despesa-campo-conta-server");
    const fatura = async () => { const f: any = await faturasDaConta("e1", "visa", new Date()); const m = f.faturas.find((x: any) => x.mes === "2026-03"); return [m.total, m.pago, m.aPagar, m.situacao]; };
    const despesas = async (mes: string) => (await competenciaDaEmpresa("e1", { mes } as any)).totais.despesas.v;
    const [fev, mar] = [await despesas("2026-02"), await despesas("2026-03")];
    const compra = (extra: Record<string, unknown>) => despesa({ contaBancariaId: "visa", dataCompetencia: "2026-02-25", dataVencimento: "2026-03-12", ...extra });

    await recusa(() => compra({ valorTotal: 120 }));
    const vista = await entrou(await compra({ descricao: "Cartão à vista", valorTotal: 120, ...VISTO }));
    await entrou(await compra({ descricao: "Cartão em três", valorTotal: 100, parcelas: [["2026-03-12", 33.34], ["2026-04-12", 33.33], ["2026-05-12", 33.33]].map(([vencimento, valor]) => ({ vencimento, valor })), ...VISTO }));
    await entrou(await compra({ descricao: "Cartão paga", valorTotal: 60, baixaEm: "2026-03-05", ...VISTO }));
    await recusa(() => compra({ valorTotal: 60, baixaEm: "2026-02-25", ...VISTO }), FEV_BAIXA);
    expect(await fatura()).toEqual([213.34, 0, 213.34, "VENCIDA"]);
    expect([await despesas("2026-02"), await despesas("2026-03")]).toEqual([+(fev - 280).toFixed(2), mar]);

    const pagar = (data: string) => chamar("contas-bancarias/[id]/pagar-fatura", "POST", { mes: "2026-03", contaOrigemId: "cb1", data, valor: 213.34 }, "visa");
    await recusa(() => pagar("2026-02-27"), FEV_BAIXA);
    expect(await prisma.transferenciaConta.count()).toBe(0);
    await entrou(await pagar("2026-03-15"));
    expect(await fatura()).toEqual([213.34, 213.34, 0, "PAGA"]);
    const p = await prisma.pagamentoContaPagar.findMany({ where: { contaPagarId: vista.id } });
    expect(p.map((x: any) => [Number(x.valor), chave(x.dataPagamento)])).toEqual([[120, "2026-03-15"]]);
    expect([await despesas("2026-02"), await despesas("2026-03")]).toEqual([+(fev - 280).toFixed(2), mar]);
    const lista = (await doFechamento()).depois.filter((l: any) => l.descricao.startsWith("Cartão")).map((l: any) => [l.descricao.replace(/ \(.*| —.*/, ""), l.valor]);
    expect(Object.fromEntries(lista)).toEqual({ "Cartão à vista": 120, "Cartão em três": 100, "Cartão paga": 60 });

    // A linha do extrato do cartão: a compra já lançada concilia; a nova no mês fechado não nasce por ali
    await prisma.extratoImportacao.create({ data: { id: "iv", empresaId: "e1", contaBancariaId: "visa", arquivoNome: "x.ofx" } });
    await prisma.extratoItem.createMany({ data: [["x1", -80], ["x2", -45]].map(([id, valor]) => ({ id, empresaId: "e1", contaBancariaId: "visa", importacaoId: "iv", idBanco: id, data: new Date("2026-02-26"), valor, descricao: "COMPRA" })) });
    const lancada = await entrou(await compra({ descricao: "Do extrato", valorTotal: 80, dataCompetencia: "2026-02-26", ...VISTO }));
    expect(await conciliar({ empresaId: "e1", usuarioId: "uA", itemId: "x1", chave: `cp:${lancada.id}` } as any)).toMatchObject({ ok: true });
    expect(await novoLancamento({ empresaId: "e1", usuarioId: "uA", itemId: "x2", dados: { descricao: "Nova", categoriaId: "catD" } } as any)).toMatchObject({ ok: false, status: 409, erro: FEV });
    // A despesa de campo paga no cartão da empresa também não entra no mês fechado
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "Rita", cpf: "1", telefone: "62900000000" } });
    const campo = await prisma.despesaCampo.create({ data: { empresaId: "e1", tecnicoId: "t1", usuarioId: "uA", categoria: "COMBUSTIVEL", valor: 45, data: new Date("2026-02-25"), pagamento: "EMPRESA", contaBancariaId: "visa", clientId: "campo-1" } });
    await expect(prisma.$transaction((tx: any) => lancarContaPagaDaDespesa(tx, { empresaId: "e1", despesaId: campo.id, contaBancariaId: "visa", usuarioId: "uA", comprovante: null }))).rejects.toMatchObject({ message: FEV });
    expect(await despesas("2026-02")).toBe(+(fev - 360).toFixed(2));
    await noRelogio();
  });

  it("o pacote enviado de novo recomeça a lista; reabrir o mês tira", async () => {
    vi.setSystemTime(new Date("2026-03-16T15:00:00.000Z"));
    await prisma.pacoteContadorEnvio.create({ data: { empresaId: "e1", competencia: "2026-02", situacao: "ENVIADO", destinatarios: [], criadoEm: new Date("2026-03-16T14:00:00Z") } as any });
    expect((await doFechamento()).depois).toEqual([]);
    await entrou(await despesa({ descricao: "Depois do envio", ...VISTO }));
    expect((await doFechamento()).depois.map((l: any) => l.descricao)).toEqual(["Depois do envio"]);
    vi.setSystemTime(new Date("2026-03-17T15:00:00.000Z"));
    expect((await fechar("REABRIR", "2026-02", "Conferir")).status).toBe(200);
    expect((await doFechamento()).depois).toEqual([]);
  });
});
