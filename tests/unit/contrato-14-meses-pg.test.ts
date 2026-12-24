/**
 * Um contrato seguido por 14 meses (jan/2027 a fev/2028) com o relógio simulado, pelas rotas de verdade, num PostgreSQL
 * real. Dados fictícios. Cobrança do mês que acabou no dia 3 do mês seguinte (a competência padrão do Faturar o mês),
 * paga no mesmo dia, salvo os casos do roteiro:
 *  - jan e fev a R$ 1.000; aditivo em 15/03 (todas as próximas) para R$ 1.200;
 *  - maio sem pagamento (vencido no painel e nos inadimplentes), pago em 20/07 com multa e juros;
 *  - suspenso em 20/06 (antes de faturar junho) e de volta em 05/08: junho fica e é cobrado, julho não existe;
 *  - renovado em 15/12 até dez/2028; reajuste de 10% aplicado em 02/01/2028 (R$ 1.320);
 *  - encerrado em 14/02/2028: fevereiro proporcional (14 de 29 dias) só nesta parcela e multa de rescisão à parte.
 * Confere: uma cobrança por competência (nenhuma em dobro; só julho sem, pela suspensão), e os mesmos números na DRE
 * (competência), no fluxo de caixa (realizado), no painel e nos inadimplentes.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/contrato-14-meses-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG, bancoDeTeste, chamarRota, logarComo } from "../util/modulos-pg";

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));
vi.setConfig({ testTimeout: 120_000 });

const semNbsp = (a: string[]) => a.map((t) => t.replace(/\u00a0/g, " "));
const relogio = (dia: string) => vi.setSystemTime(new Date(`${dia}T15:00:00.000Z`));
const prox = (comp: string) => {
  const [a, m] = comp.split("-").map(Number);
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
};
/** Fevereiro de 2028 proporcional: 14 de 29 dias de R$ 1.320 */
const PROPORCIONAL = Math.round((1320 * 14 / 29) * 100) / 100; // 637,24
/** Multa de rescisão: 20% do que faltava (mar a dez/2028: 10 × R$ 1.320) */
const MULTA = 2640;

/** O que cada competência deve cobrar (julho/2027: nada, o contrato estava suspenso o mês todo) */
const ESPERADO: Record<string, number> = {
  "2027-01": 1000, "2027-02": 1000, "2027-03": 1200, "2027-04": 1200, "2027-05": 1200, "2027-06": 1200,
  "2027-08": 1200, "2027-09": 1200, "2027-10": 1200, "2027-11": 1200, "2027-12": 1200,
  "2028-01": 1320, "2028-02": PROPORCIONAL,
};

describe.skipIf(!URL_PG)("Contrato por 14 meses com o relógio simulado (PostgreSQL real)", () => {
  const banco = bancoDeTeste("teste_ct14");
  let prisma: any;
  let id = "";
  const corpo: Record<string, unknown> = {
    numero: "CT-0001", clienteId: "c1", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal: 1000,
    dataInicio: "2027-01-01", dataFim: "2027-12-31", reajusteAtivo: true, reajusteIndice: "PERCENTUAL_FIXO", reajustePercentual: 10,
    // D5: a multa de rescisão cadastrada (20% do que falta da vigência); o Encerrar só sugere
    multaRescisaoTipo: "PERCENTUAL", multaRescisao: 20,
  };

  beforeAll(async () => {
    prisma = await banco.subir();
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Teste", cnpj: "11111111000111", email: "e1@ficticio.test" } });
    await prisma.usuario.create({ data: { id: "uAdmin", empresaId: "e1", nome: "Admin", email: "a1@ficticio.test", senha: "x", role: "ADMIN" } });
    await prisma.configuracao.create({ data: { empresaId: "e1", faturarEsperaConferencia: false } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Condomínio Fictício", cpfCnpj: "11222333000181", diaFaturamento: 10 } });
    await prisma.contaBancaria.create({ data: { id: "cb1", empresaId: "e1", nome: "Banco Fictício", saldoInicial: 0 } });
    const { criarPlanoPadrao } = await import("@/lib/financeiro/plano-categorias-server");
    await criarPlanoPadrao(prisma, "e1");
    vi.useFakeTimers({ toFake: ["Date"] });
    logarComo(sessao);
  }, 240_000);
  afterAll(async () => { vi.useRealTimers(); await banco.descer(); });

  /** A rotina diária (o que o cron faz) a cada dia em que o relógio para */
  const dia = async (d: string) => {
    relogio(d);
    const fin = await import("@/lib/financeiro-server");
    await fin.marcarContasReceberVencidas("e1");
    await fin.rolarHorizonteDePrevisoes({ empresaId: "e1" });
  };
  /** As contas do contrato que valem (não canceladas), por competência */
  const cobrancas = async (contratoId = id) => {
    const lista = await prisma.contaReceber.findMany({ where: { contratoId, status: { not: "CANCELADO" }, excluidaEm: null } });
    const r: Record<string, { status: string; valor: number; n: number }> = {};
    for (const c of lista) {
      const k = `${c.refAno}-${String(c.refMes).padStart(2, "0")}`;
      r[k] = { status: c.status, valor: Number(c.valor), n: (r[k]?.n ?? 0) + 1 };
    }
    return r;
  };
  const situacao = async (comp: string) => (await cobrancas())[comp]?.status ?? "—";
  const linhaDoMes = async (comp: string) => {
    const g = await chamarRota("faturar-mes", "GET", undefined, {}, `?competencia=${comp}`);
    expect(g.status).toBe(200);
    return (g.json.clientes as any[]).flatMap((c) => c.linhas).find((l) => l.chave === `contrato:${id}`) ?? null;
  };
  /** Faturar o mês da competência + a nota registrada (a conta passa a "A receber") */
  const faturar = async (comp: string) => {
    const linha = await linhaDoMes(comp);
    if (!linha) return null;
    const p = await chamarRota("faturar-mes", "POST", { competencia: comp, clientes: [{ clienteId: "c1", chaves: [`contrato:${id}`] }] });
    expect(p.status, JSON.stringify(p.json)).toBe(200);
    const [ano, mes] = comp.split("-").map(Number);
    const m = await prisma.medicao.findFirst({ where: { contratoId: id, ano, mes, status: "PC_RECEBIDO" } });
    const nf = await chamarRota("medicoes/[id]/acao", "POST", { acao: "REGISTRAR_NF", nfNumero: `NF-${comp}` }, { id: m.id });
    expect(nf.status).toBe(200);
    return linha.valor as number;
  };
  const pagar = async (comp: string, data: string, extra: Record<string, unknown> = {}) => {
    const [ano, mes] = comp.split("-").map(Number);
    const c = await prisma.contaReceber.findFirst({ where: { contratoId: id, refAno: ano, refMes: mes, status: { in: ["A_RECEBER", "ATRASADO"] } } });
    const r = await chamarRota("contas-receber/[id]/recebimentos", "POST", { data, contaBancariaId: "cb1", formaPagamento: "PIX", ...extra }, { id: c.id });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
  };
  /** O mês que acabou: faturado e pago no dia 3 do mês seguinte */
  const mesNormal = async (comp: string) => {
    await dia(`${prox(comp)}-03`);
    expect(await faturar(comp)).toBe(ESPERADO[comp]);
    await pagar(comp, `${prox(comp)}-03`);
  };
  const mudarStatus = (status: string, motivo: string) => chamarRota("contratos/[id]/status", "PATCH", { status, motivo }, { id });
  const painel = async () => (await import("@/lib/dashboard/dados")).dadosFinanceiro("e1");

  it("jan e fev/2027: uma cobrança por mês, no valor do contrato", async () => {
    relogio("2027-01-05");
    // D1: a categoria escolhida no contrato (a receita de serviços, na Receita bruta da DRE)
    corpo.categoriaId = (await prisma.categoriaFinanceira.findFirst({ where: { empresaId: "e1", nome: "Receitas de Serviços" } })).id;
    const r = await chamarRota("contratos", "POST", corpo);
    expect(r.status).toBe(201);
    id = r.json.id;
    // As 12 previsões da vigência, uma por competência
    const inicio = await cobrancas();
    expect(Object.keys(inicio)).toHaveLength(12);
    expect(Object.values(inicio).every((c) => c.status === "PREVISTO" && c.valor === 1000 && c.n === 1)).toBe(true);
    await mesNormal("2027-01");
    await mesNormal("2027-02");
    expect(await situacao("2027-02")).toBe("RECEBIDO");
  });

  it("aditivo em 15/03 (todas as próximas): março, ainda não faturado, já vai com R$ 1.200; jan e fev não mudam", async () => {
    await dia("2027-03-15");
    const ed = await chamarRota("contratos/[id]", "PUT", { ...corpo, valorMensal: 1200, aplicarValor: "TODAS" }, { id });
    expect(ed.status, JSON.stringify(ed.json)).toBe(200);
    const c = await cobrancas();
    expect([c["2027-01"].valor, c["2027-02"].valor, c["2027-03"].valor, c["2027-12"].valor]).toEqual([1000, 1000, 1200, 1200]);
    // nenhuma cobrança a mais pelo meio mês (o Conta Azul também não faz proporcional no aditivo)
    expect(Object.values(c).every((x) => x.n === 1)).toBe(true);
    await mesNormal("2027-03");
    await mesNormal("2027-04");
  });

  it("maio sem pagamento: vencido no painel e nos inadimplentes", async () => {
    await dia("2027-06-03");
    expect(await faturar("2027-05")).toBe(1200);
    await dia("2027-06-20");
    expect(await situacao("2027-05")).toBe("ATRASADO");
    const p = await painel();
    expect(p.vencidos).toEqual({ valor: 1200, quantidade: 1, clientes: 1 });
    const { inadimplentesDaEmpresa } = await import("@/lib/financeiro/inadimplentes-server");
    const ina = await inadimplentesDaEmpresa("e1");
    expect([ina.total, ina.parcelas, ina.clientes.length]).toEqual([1200, 1, 1]);
  });

  it("suspenso em 20/06: junho (antes de faturar) fica e é cobrado; julho em diante sai", async () => {
    const imp = await chamarRota("contratos/[id]/impacto", "GET", undefined, { id }, "?status=SUSPENSO");
    expect(semNbsp(imp.json.avisos)).toEqual([
      "Cancela 6 previsões de cobrança em aberto (R$ 7.200,00): o que já foi faturado ou recebido não muda.",
      "Fica 1 cobrança deste mês ou de antes (R$ 1.200,00), ainda não faturada: sai no Faturar o mês.",
      "Para cobrar só a parte usada do mês, edite o valor só desta parcela antes de faturar.",
      "Continua em aberto 1 cobrança já emitida (R$ 1.200,00): receba ou cancele em Contas a receber.", // maio, vencida
    ]);
    expect((await mudarStatus("SUSPENSO", "Inadimplência")).status).toBe(200);
    const c = await cobrancas();
    expect(c["2027-06"]).toEqual({ status: "PREVISTO", valor: 1200, n: 1 });
    expect(c["2027-07"]).toBeUndefined();
    expect(c["2027-05"].status).toBe("ATRASADO"); // a dívida continua

    // Julho: o Faturar o mês ainda traz junho (o mês em que parou) e só ele
    await dia("2027-07-03");
    expect(await linhaDoMes("2027-07")).toBeNull();
    expect(await faturar("2027-06")).toBe(1200);
    expect(await linhaDoMes("2027-06")).toBeNull(); // faturado: não aparece de novo
  });

  it("maio pago em 20/07 com multa e juros; volta a ativo em 05/08: agosto em diante voltam, julho não", async () => {
    await dia("2027-07-20");
    await pagar("2027-05", "2027-07-20", { multa: 24, juros: 28 });
    await pagar("2027-06", "2027-07-20");
    expect((await painel()).recebidoMes).toBe(1200 + 52 + 1200);

    await dia("2027-08-05");
    const imp = await chamarRota("contratos/[id]/impacto", "GET", undefined, { id }, "?status=ATIVO");
    expect(imp.status).toBe(200);
    expect((await mudarStatus("ATIVO", "Acordo pago")).status).toBe(200);
    const c = await cobrancas();
    expect(c["2027-07"]).toBeUndefined();
    expect(["2027-08", "2027-09", "2027-10", "2027-11", "2027-12"].map((k) => [c[k]?.status, c[k]?.valor, c[k]?.n]))
      .toEqual(Array(5).fill(["PREVISTO", 1200, 1]));
    for (const m of ["2027-08", "2027-09", "2027-10", "2027-11"]) await mesNormal(m);
  });

  it("renovado em 15/12 até dez/2028: 2028 nasce com R$ 1.200, dezembro/2027 não duplica", async () => {
    await dia("2027-12-15");
    const rn = await chamarRota("contratos/[id]/renovacao", "POST", { fimNovo: "2028-12-31", fimEsperado: "2027-12-31", reajuste: null }, { id });
    expect(rn.status, JSON.stringify(rn.json)).toBe(200);
    expect(rn.json.previsoesCriadas).toBe(12);
    const c = await cobrancas();
    expect(c["2027-12"]).toEqual({ status: "PREVISTO", valor: 1200, n: 1 });
    expect(Object.keys(c).filter((k) => k.startsWith("2028"))).toHaveLength(12);
  });

  it("reajuste de 10% em 02/01/2028: dezembro (ainda não faturado) fica em R$ 1.200; janeiro em diante R$ 1.320", async () => {
    await dia("2028-01-02");
    const rj = await chamarRota("contratos/[id]/reajuste", "POST", { acao: "APLICAR", ano: 2028, valorEsperado: 1200 }, { id });
    expect(rj.status, JSON.stringify(rj.json)).toBe(200);
    expect([rj.json.valorAnterior, rj.json.valorNovo, rj.json.previsoesAtualizadas]).toEqual([1200, 1320, 12]);
    const c = await cobrancas();
    expect([c["2027-12"].valor, c["2028-01"].valor, c["2028-12"].valor]).toEqual([1200, 1320, 1320]);
    await mesNormal("2027-12");
    await mesNormal("2028-01");
  });

  it("encerrado em 14/02/2028 (D5): o Frivo sugere o proporcional e a multa; viram cobrança só no Confirmar", async () => {
    await dia("2028-02-14");
    // 1) o impacto diz o que sai e o que fica, e SUGERE (nada é gravado)
    const imp = await chamarRota("contratos/[id]/impacto", "GET", undefined, { id }, "?status=ENCERRADO");
    expect(semNbsp(imp.json.avisos)).toEqual([
      "Cancela 10 previsões de cobrança em aberto (R$ 13.200,00): o que já foi faturado ou recebido não muda.",
      "Fica 1 cobrança deste mês ou de antes (R$ 1.320,00), ainda não faturada: sai no Faturar o mês.",
    ]);
    const s = imp.json.sugestao;
    expect(s.proporcional).toMatchObject({ refAno: 2028, refMes: 2, valor: 1320, dias: 14, diasNoMes: 29, proporcional: PROPORCIONAL });
    expect(semNbsp([s.proporcional.conta])).toEqual(["R$ 1.320,00 × 14 de 29 dias de 02/2028 = R$ 637,24"]);
    expect(s.multa).toMatchObject({ tipo: "PERCENTUAL", taxa: 20, base: 13200, cobrancas: 10, valor: MULTA, vencimento: "2028-02-24" });
    expect(semNbsp([s.multa.conta])).toEqual(["20% de R$ 13.200,00 (10 cobranças que saem) = R$ 2.640,00"]);
    // só olhar não muda nada
    expect((await cobrancas())["2028-02"].valor).toBe(1320);
    expect(await prisma.contaReceber.count({ where: { empresaId: "e1", descricao: { contains: "Multa de rescisão" } } })).toBe(0);

    // 2) a pessoa confirma o que o modal sugeriu
    const r0 = await chamarRota("contratos/[id]/status", "PATCH", {
      status: "ENCERRADO", motivo: "Rescisão pelo cliente",
      proporcional: { contaId: s.proporcional.contaId, valor: s.proporcional.proporcional },
      multa: { valor: s.multa.valor, vencimento: s.multa.vencimento },
    }, { id });
    expect(r0.status, JSON.stringify(r0.json)).toBe(200);
    const c = await cobrancas();
    expect(c["2028-02"]).toEqual({ status: "PREVISTO", valor: PROPORCIONAL, n: 1 });
    expect(Object.keys(c).filter((k) => k > "2028-02")).toEqual([]);
    // o "só esta parcela" fica na linha do tempo da cobrança de fevereiro
    const ev = await prisma.contaReceberEvento.findFirst({ where: { contaReceberId: s.proporcional.contaId, tipo: "EDITADA" }, orderBy: { criadoEm: "desc" } });
    expect(semNbsp([ev.detalhe])[0]).toContain("R$ 1.320,00 → R$ 637,24");

    // 3) a multa: receita avulsa do cliente (Multas recebidas), competência no dia do encerramento
    const multa = await prisma.contaReceber.findUnique({ where: { id: r0.json.multa.id } });
    expect([multa.descricao, Number(multa.valor), multa.status, multa.categoria, multa.clienteId]).toEqual(["Multa de rescisão do contrato CT-0001", MULTA, "A_RECEBER", "Multas recebidas", "c1"]);
    expect([multa.dataCompetencia.toISOString().slice(0, 10), multa.dataVencimento.toISOString().slice(0, 10)]).toEqual(["2028-02-14", "2028-02-24"]);
    await dia("2028-02-24");
    const r = await chamarRota("contas-receber/[id]/recebimentos", "POST", { data: "2028-02-24", contaBancariaId: "cb1", formaPagamento: "PIX" }, { id: multa.id });
    expect(r.status).toBe(201);

    // 4) em março, o Faturar o mês cobra fevereiro (proporcional) uma vez só; março não aparece
    await dia("2028-03-03");
    expect(await linhaDoMes("2028-03")).toBeNull();
    expect(await faturar("2028-02")).toBe(PROPORCIONAL);
    await pagar("2028-02", "2028-03-03");
    expect(await linhaDoMes("2028-02")).toBeNull();
  });

  it("uma cobrança por competência: nenhuma em dobro, nenhum mês pulado (só julho, suspenso)", async () => {
    const c = await cobrancas();
    expect(Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v.valor]))).toEqual(ESPERADO);
    expect(Object.values(c).every((v) => v.n === 1 && v.status === "RECEBIDO")).toBe(true);
    const meds = await prisma.medicao.findMany({ where: { contratoId: id, status: { not: "CANCELADA" } } });
    const porComp = meds.map((m: any) => `${m.ano}-${String(m.mes).padStart(2, "0")}`);
    expect(porComp.sort()).toEqual(Object.keys(ESPERADO).sort());
    expect(meds.reduce((s: number, m: any) => s + Number(m.valorLiquido), 0)).toBeCloseTo(14757.24, 2);
  });

  it("DRE (competência), fluxo de caixa (realizado) e painel com os mesmos números", async () => {
    const { dreDaEmpresa } = await import("@/lib/financeiro/dre-server");
    const { fluxoMensalDaEmpresa } = await import("@/lib/financeiro/fluxo-caixa-server");
    for (const ano of [2027, 2028]) {
      const dre = await dreDaEmpresa("e1", "competencia", { ano: String(ano) });
      // Receita bruta de cada mês = a cobrança daquela competência (antes, a de janeiro caía em fevereiro, quando saiu
      // a fatura; julho, suspenso, aparecia com a de junho e dezembro/2027 ia para janeiro/2028)
      const esperado = Array.from({ length: 12 }, (_, i) => ESPERADO[`${ano}-${String(i + 1).padStart(2, "0")}`] ?? 0);
      expect(dre.receitaBruta.slice(0, 12).map((v) => Math.round(v * 100) / 100), `DRE ${ano}`).toEqual(esperado);
      // Em Outras receitas, a multa de rescisão no mês dela e os R$ 52 de juros e multa de atraso em julho, na data da
      // baixa (decisão de 22/12: os encargos entram na competência, na categoria deles)
      const outras = (dre.linhas as any[]).find((l) => l.tipo === "secao" && l.secao.secao === "OUTRAS_RECEITAS").secao.valores.slice(0, 12);
      expect(outras, `Outras receitas ${ano}`).toEqual(Array.from({ length: 12 }, (_, i) => (ano === 2028 && i === 1 ? MULTA : ano === 2027 && i === 6 ? 52 : 0)));
    }
    // Recebido por mês no fluxo realizado: a cobrança de cada mês entra no dia 3 do seguinte; maio (com R$ 52 de multa
    // e juros) e junho em 20/07; em fev/2028, janeiro e a multa de rescisão; em março, o proporcional
    const fluxo2027 = await fluxoMensalDaEmpresa("e1", { ano: "2027" });
    const fluxo2028 = await fluxoMensalDaEmpresa("e1", { ano: "2028" });
    expect(fluxo2027.meses.map((m) => m.recebimentos.realizado)).toEqual([0, 1000, 1000, 1200, 1200, 0, 2452, 0, 1200, 1200, 1200, 1200]);
    expect(fluxo2028.meses.slice(0, 3).map((m) => m.recebimentos.realizado)).toEqual([1200, 1320 + MULTA, PROPORCIONAL]);
    const recebido = [...fluxo2027.meses, ...fluxo2028.meses].reduce((s, m) => s + Math.round(m.recebimentos.realizado * 100), 0);
    expect(recebido).toBe(Math.round((14757.24 + MULTA + 52) * 100));
    // Painel em 03/03/2028: o recebido do mês é o proporcional; nada em aberto nem vencido
    const p = await painel();
    expect([p.recebidoMes, p.aReceber.valor, p.vencidos.valor]).toEqual([PROPORCIONAL, 0, 0]);
  });

  it("a fatura cancelada de fevereiro (contrato encerrado) volta a ser previsão e é cobrada de novo uma vez só", async () => {
    const m = await prisma.medicao.findFirst({ where: { contratoId: id, ano: 2028, mes: 2, status: { not: "CANCELADA" } } });
    const conta = await prisma.contaReceber.findFirst({ where: { medicaoId: m.id } });
    const rec = await prisma.contaReceberRecebimento.findFirst({ where: { contaReceberId: conta.id } });
    const est = await chamarRota("contas-receber/[id]/recebimentos/estornar", "POST", { recebimentoId: rec.id, motivo: "Teste" }, { id: conta.id });
    expect(est.status, JSON.stringify(est.json)).toBeLessThan(300);
    const can = await chamarRota("medicoes/[id]/acao", "POST", { acao: "CANCELAR", motivo: "Refazer" }, { id: m.id });
    expect(can.status, JSON.stringify(can.json)).toBe(200);
    expect((await cobrancas())["2028-02"]).toEqual({ status: "PREVISTO", valor: PROPORCIONAL, n: 1 });
    expect(await faturar("2028-02")).toBe(PROPORCIONAL);
    expect(await linhaDoMes("2028-02")).toBeNull();
    expect((await cobrancas())["2028-02"]).toEqual({ status: "A_RECEBER", valor: PROPORCIONAL, n: 1 });
  });

  it("contrato Cancelado continua cancelando todas as previsões, inclusive a do mês", async () => {
    await dia("2028-03-10");
    const r = await chamarRota("contratos", "POST", { ...corpo, numero: "CT-0002", dataInicio: "2028-03-01", dataFim: "2028-08-31" });
    expect(r.status).toBe(201);
    const imp = await chamarRota("contratos/[id]/impacto", "GET", undefined, { id: r.json.id }, "?status=CANCELADO");
    expect(semNbsp(imp.json.avisos)).toEqual(["Cancela 6 previsões de cobrança em aberto (R$ 6.000,00): o que já foi faturado ou recebido não muda."]);
    expect((await chamarRota("contratos/[id]/status", "PATCH", { status: "CANCELADO", motivo: "Lançado por engano" }, { id: r.json.id })).status).toBe(200);
    expect(await cobrancas(r.json.id)).toEqual({});
    const g = await chamarRota("faturar-mes", "GET", undefined, {}, "?competencia=2028-03");
    expect((g.json.clientes as any[]).flatMap((c) => c.linhas).some((l) => l.chave === `contrato:${r.json.id}`)).toBe(false);
  });
});
