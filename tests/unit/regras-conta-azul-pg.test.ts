/**
 * As regras de 23/12/2026 (docs/financeiro/diferencas-de-regra.md), no PostgreSQL real, com o valor esperado calculado à mão:
 *  1. a perda na DRE sai em Outras despesas (as não operacionais): o Resultado operacional não muda;
 *  2. a conta renegociada conta na data da renegociação; mês fechado e renegociação antiga não mudam; desfazer volta;
 *  3. o em aberto do Extrato e do Fluxo diário vai pela data de previsão, como no Fluxo mensal;
 *  5. o item da nota ligado direto à obra leva o frete e o imposto, na ficha da obra e na margem;
 *  e o Gráfico de vendas põe a mensalidade no mês que ela cobra, como a Competência.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/regras-conta-azul-pg
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";

vi.setConfig({ testTimeout: 90_000 });
const AGORA = new Date("2026-12-22T15:00:00.000Z");
const dia = (d: string) => new Date(`${d}T00:00:00.000Z`);
const banco = bancoDeTeste("teste_regras_ca");

describe.skipIf(!URL_PG)("regras do Conta Azul (PostgreSQL real)", () => {
  let prisma: any, n = 0;
  const conta = (valor: number, competencia: string | null, o: Record<string, unknown> = {}, empresaId = "e1") => prisma.contaReceber.create({ data: {
    empresaId, clienteId: empresaId === "e1" ? "c1" : "c2", numero: `CR-${String(++n).padStart(3, "0")}`, descricao: "Manutenção", valor, status: "A_RECEBER",
    dataVencimento: dia("2026-12-30"), dataCompetencia: competencia ? dia(competencia) : null, ...(empresaId === "e1" && { categoriaId: "serv" }), ...o,
  } });
  const renegociar = async (contaIds: string[], plano: [string, number][], o: Record<string, unknown> = {}) => {
    const m = await import("@/lib/financeiro/renegociacao-server");
    const r = await prisma.$transaction((tx: any) => m.renegociar(tx, { empresaId: "e1", contaIds, plano: plano.map(([vencimento, valor]) => ({ vencimento, valor })), usuarioId: "u1", ...o }));
    // A criação vem do relógio do banco; a regra lê o dia de "hoje"
    await prisma.contaReceber.updateMany({ where: { OR: [{ id: r.id }, { lancamentoId: r.id }] }, data: { criadoEm: new Date() } });
    return r;
  };
  const competencia = async (mes: string, empresaId = "e1") => {
    const { competenciaDaEmpresa } = await import("@/lib/financeiro/competencia-server");
    return (await competenciaDaEmpresa(empresaId, { mes }, new Date())).visiveis.filter((l) => l.tipo === "ENTRADA" && !l.encargo).map((l) => [l.numero, l.dia, l.valor]);
  };
  const dre = async (empresaId = "e1") => {
    const { dreDaEmpresa } = await import("@/lib/financeiro/dre-server");
    const linhas: any[] = (await dreDaEmpresa(empresaId, "competencia", { ano: "2026" }, new Date())).linhas;
    return (id: string, mes: number) => { const l = linhas.find((x) => (x.secao?.id ?? x.id) === id); return (l?.secao ?? l)?.valores[mes - 1] ?? 0; };
  };
  const limpar = async () => { await prisma.contaReceberEvento.deleteMany({}); await prisma.contaReceber.updateMany({ data: { renegociadaEmId: null } }); await prisma.contaReceber.deleteMany({ where: { lancamentoId: { not: null } } }); await prisma.contaReceber.deleteMany({}); };

  beforeAll(async () => {
    prisma = await banco.subir();
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(AGORA);
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Empresa fictícia", cnpj: "04252011000110", email: "a@ficticio.test" }, { id: "e2", nome: "Outra fictícia", cnpj: "98765432000110", email: "b@ficticio.test" }] });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Gestora", email: "g@ficticio.test", senha: "x" } });
    await prisma.cliente.createMany({ data: [{ id: "c1", empresaId: "e1", nome: "Cliente fictício", cpfCnpj: "11222333000181" }, { id: "c2", empresaId: "e2", nome: "Outro fictício", cpfCnpj: "11222333000181" }] });
    await prisma.fornecedor.create({ data: { id: "f1", empresaId: "e1", nome: "Fornecedor fictício" } });
    await prisma.categoriaFinanceira.create({ data: { id: "g301", empresaId: "e1", nome: "Receitas de serviços", tipo: "RECEITA", grupo: true, codigo: "3.01" } });
    await prisma.categoriaFinanceira.create({ data: { id: "serv", empresaId: "e1", nome: "Serviços", tipo: "RECEITA", grupoId: "g301" } });
  }, 180_000);
  afterAll(async () => { vi.useRealTimers(); await banco.descer(); });

  it("1. perda: fora do Resultado operacional, dentro do Resultado líquido", async () => {
    await limpar();
    await conta(1000, "2026-11-05");
    await conta(250, "2026-11-06", { status: "PERDA", perdaEm: new Date("2026-12-10T12:00:00Z"), valorPerda: 250 });
    const d = await dre();
    expect([d("RECEITA_BRUTA", 11), d("DESPESAS_OPERACIONAIS", 12), d("RESULTADO_OPERACIONAL", 12), d("OUTRAS_DESPESAS", 12), d("RESULTADO_LIQUIDO", 12)]).toEqual([1250, 0, 0, -250, -250]);
  });

  it("2. renegociada: o saldo vai para o dia da renegociação e o recebido fica; a DRE soma o mesmo no ano", async () => {
    await limpar();
    const a = await conta(1000, "2026-10-10", { valorRecebido: 400 });
    const r = await renegociar([a.id], [["2027-01-10", 325], ["2027-02-10", 325]], { juros: 50 });
    expect(r.competencia).toEqual({ data: "2026-12-22", mantidas: [], aviso: null });
    expect([await competencia("2026-10"), await competencia("2026-12"), await competencia("2027-01")]).toEqual([[[a.numero, "2026-10-10", 400]], [[a.numero, "2026-12-22", 600]], []]);
    const d = await dre();
    expect([d("RESULTADO_LIQUIDO", 10), d("RESULTADO_LIQUIDO", 12)]).toEqual([400, 650]); // 600 + 50 de juros
    // As cobranças novas mostram a competência da renegociação
    expect((await prisma.contaReceber.findMany({ where: { lancamentoId: r.id } })).map((x: any) => x.dataCompetencia.toISOString().slice(0, 10))).toEqual(["2026-12-22", "2026-12-22"]);
    // A venda continua no mês dela
    const { vendasNoPeriodo } = await import("@/lib/financeiro/vendas-periodo-server");
    const { lerPeriodo } = await import("@/lib/periodo");
    expect([await vendasNoPeriodo("e1", lerPeriodo({ mes: "2026-10" })), await vendasNoPeriodo("e1", lerPeriodo({ mes: "2026-12" }))]).toEqual([1000, 0]);

    // Renegociada de novo em janeiro, só a 2ª parcela: metade do saldo segue para lá
    const p2 = await prisma.contaReceber.findFirst({ where: { lancamentoId: r.id, parcelaNumero: 2 } });
    vi.setSystemTime(new Date("2027-01-08T15:00:00Z"));
    await renegociar([p2.id], [["2027-03-10", 325]]);
    expect([await competencia("2026-10"), await competencia("2026-12"), await competencia("2027-01")]).toEqual([[[a.numero, "2026-10-10", 400]], [[a.numero, "2026-12-22", 300]], [[a.numero, "2027-01-08", 300]]]);
    vi.setSystemTime(AGORA);
  });

  it("2. mês fechado: a competência original fica, com a linha do aviso; pacote enviado antes do fim do mês não fecha", async () => {
    await limpar();
    const envio = (competencia: string, situacao: string, criadoEm: string, empresaId = "e1") => prisma.pacoteContadorEnvio.create({ data: { empresaId, competencia, situacao, criadoEm: new Date(criadoEm) } });
    await envio("2026-10", "ENVIADO", "2026-11-05T12:00:00Z");
    await envio("2026-11", "ENVIADO", "2026-11-28T12:00:00Z"); // com o mês em andamento
    await envio("2026-11", "FALHOU", "2026-12-05T12:00:00Z");
    await envio("2026-11", "ENVIADO", "2026-12-05T12:00:00Z", "e2");
    const [out, nov] = [await conta(300, "2026-10-10"), await conta(200, "2026-11-10")];
    const { renegociaveisDoCliente } = await import("@/lib/financeiro/renegociacao-server");
    expect((await renegociaveisDoCliente("e1", "c1")).map((c: any) => [c.id, c.mesFechado])).toEqual([[out.id, "2026-10"], [nov.id, null]]);
    const r = await renegociar([out.id, nov.id], [["2027-01-10", 500]]);
    expect(r.competencia).toEqual({ data: "2026-12-22", mantidas: [{ id: out.id, numero: out.numero, mes: "2026-10" }], aviso: "Mês 10/2026 já fechado: a competência original fica." });
    expect([await competencia("2026-10"), await competencia("2026-11"), await competencia("2026-12")]).toEqual([[[out.numero, "2026-10-10", 300]], [], [[nov.numero, "2026-12-22", 200]]]);
    const evento = await prisma.contaReceberEvento.findFirst({ where: { contaReceberId: out.id, tipo: "RENEGOCIADA" } });
    expect(evento.detalhe).toContain("mês 10/2026 já fechado: competência original mantida");

    // Desfeita: cada uma volta para o mês dela
    const { desfazerRenegociacao } = await import("@/lib/financeiro/renegociacao-server");
    await prisma.$transaction((tx: any) => desfazerRenegociacao(tx, { empresaId: "e1", contaId: r.id, motivo: "Desistiu do acordo", usuarioId: "u1" }));
    expect([await competencia("2026-10"), await competencia("2026-11"), await competencia("2026-12")]).toEqual([[[out.numero, "2026-10-10", 300]], [[nov.numero, "2026-11-10", 200]], []]);
    await prisma.pacoteContadorEnvio.deleteMany({});
  });

  it("2. a renegociação de antes da regra não muda sozinha, e uma empresa não mexe na outra", async () => {
    await limpar();
    const nova = await conta(500, null, {}, "e2");
    const velha = await conta(500, "2026-09-10", { status: "RENEGOCIADO", renegociadaEmId: nova.id }, "e2");
    const a = await conta(100, "2026-11-10");
    await renegociar([a.id], [["2027-01-10", 100]]);
    expect([await competencia("2026-09", "e2"), await competencia("2026-12", "e2"), await competencia("2026-12")]).toEqual([[[velha.numero, "2026-09-10", 500]], [], [[a.numero, "2026-12-22", 100]]]);
  });

  it("2. fatura com retenção renegociada: o imposto fica no mês da nota, uma vez só, na DRE e na margem do contrato", async () => {
    await limpar();
    const contrato = await prisma.contrato.create({ data: { empresaId: "e1", clienteId: "c1", numero: "CT-9", tipo: "MANUTENCAO_PREVENTIVA", valorMensal: 1000, dataInicio: dia("2026-01-01"), dataFim: dia("2027-12-31") } });
    const a = await conta(950, "2026-10-10", { contratoId: contrato.id, valorBruto: 1000, valorRetencoes: 50, retIssAliquota: 5 });
    await renegociar([a.id], [["2027-01-10", 950]]);
    const d = await dre();
    expect([d("RECEITA_BRUTA", 10), d("DEDUCOES", 10), d("RECEITA_BRUTA", 12), d("DEDUCOES", 12)]).toEqual([50, -50, 950, 0]);
    const { margemDaEmpresa } = await import("@/lib/financeiro/margem-server");
    const receita = async (sp: object) => (await margemDaEmpresa("e1", { visao: "contrato", ...sp } as any, AGORA)).linhas[0]?.receita ?? 0;
    expect([await receita({ mes: "2026-10" }), await receita({ mes: "2026-12" }), await receita({ de: "2026-01-01", ate: "2026-12-31" })]).toEqual([50, 950, 1000]);
  });

  it("3. a projeção do Extrato e do Fluxo diário vai pela data de previsão, igual ao Fluxo mensal", async () => {
    await limpar();
    await conta(1111.11, null, { dataVencimento: dia("2026-12-28"), previsaoRecebimento: dia("2027-01-08") });
    const prometida = await conta(300, null, { dataVencimento: dia("2026-12-10"), previsaoRecebimento: dia("2027-01-05"), status: "ATRASADO" });
    await conta(40, null, { dataVencimento: dia("2026-12-15"), status: "ATRASADO" });
    await conta(70, null, { dataVencimento: dia("2026-12-29") });
    await prisma.contaPagar.create({ data: { empresaId: "e1", numero: "CP-1", fornecedor: "Fornecedor fictício", descricao: "Peças", valorTotal: 222.22, saldoRestante: 222.22, status: "PENDENTE", dataVencimento: dia("2026-12-29"), previsaoPagamento: dia("2027-01-09") } });
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    const { fluxoDiarioDaEmpresa, fluxoMensalDaEmpresa } = await import("@/lib/financeiro/fluxo-caixa-server");
    const dez = await extratoDaEmpresa("e1", { mes: "2026-12" }, AGORA), jan = await extratoDaEmpresa("e1", { mes: "2027-01" }, AGORA);
    expect(dez.linhas.map((l) => [l.dia, l.valor, l.situacao])).toEqual([["2026-12-15", 40, "VENCIDO"], ["2026-12-29", 70, "EM_ABERTO"]]);
    expect(jan.linhas.map((l) => [l.dia, l.valor, l.vencimento])).toEqual([["2027-01-05", 300, "2026-12-10"], ["2027-01-08", 1111.11, "2026-12-28"], ["2027-01-09", 222.22, "2026-12-29"]]);
    expect(jan.linhas[0].contaId).toBe(prometida.id);
    expect([dez.saldoFinal, jan.saldoFinal]).toEqual([70, 1258.89]); // 70 + 300 + 1.111,11 − 222,22
    const diario = await fluxoDiarioDaEmpresa("e1", { mes: "2027-01" }, AGORA);
    const mensal = (await fluxoMensalDaEmpresa("e1", { ano: "2027" }, AGORA)).meses[0];
    expect([diario.totais.recebimentos, diario.totais.pagamentos, diario.saldoFinal]).toEqual([1411.11, 222.22, 1258.89]);
    expect([mensal.recebimentos.previsto, mensal.pagamentos.previsto]).toEqual([1411.11, 222.22]);
    await prisma.contaPagar.deleteMany({});
  });

  it("5. item da nota direto na obra: custo com o frete, na ficha e na margem", async () => {
    const xml = readFileSync(path.resolve(__dirname, "fixtures/nfe/nfe-4610-frigelar.xml"), "utf8");
    const obra = await prisma.projeto.create({ data: { id: "ob1", empresaId: "e1", numero: "OBR-001", titulo: "Obra fictícia", clienteId: "c1" } });
    // Produtos 702,50 e 111,60, com 15,00 de frete: 12,94 e 2,06 pelo valor. A nota ilegível fica com o valor do item
    const nota = (chave: string, x: string, itens: object[]) => prisma.notaCompra.create({ data: {
      empresaId: "e1", fornecedorId: "f1", chaveAcesso: chave.padStart(44, "0"), numero: chave, serie: "1", dataEmissao: dia("2026-11-12"), valorTotal: 829.1, status: "LANCADA", xml: x,
      emitenteNome: "Fornecedor fictício", emitenteCnpj: "11111111000191", itens: { create: itens },
    } });
    const item = (numeroItem: number, valorTotal: number) => ({ numeroItem, codigoFornecedor: `I${numeroItem}`, descricaoFornecedor: "ITEM", unidade: "un", quantidade: 1, valorUnitario: valorTotal, valorTotal, projetoId: obra.id });
    await nota("1", xml, [item(1, 702.5), item(2, 111.6)]);
    await nota("2", "<nfe/>", [item(1, 30)]);
    const { custoRealDasObras } = await import("@/lib/projetos/custo-real-server");
    const { margemDaEmpresa } = await import("@/lib/financeiro/margem-server");
    expect((await custoRealDasObras("e1", ["ob1"], false)).get("ob1")!.total).toBe(859.1);
    expect((await margemDaEmpresa("e1", { mes: "2026-11", visao: "obra" }, AGORA)).linhas[0].material).toBe(859.1);
  });

  it("Gráfico de vendas: a mensalidade no mês que ela cobra, como na Competência", async () => {
    await limpar();
    await conta(1234.56, null, { refAno: 2026, refMes: 11, dataVencimento: dia("2026-12-05") });
    const { vendasNoPeriodo } = await import("@/lib/financeiro/vendas-periodo-server");
    const { lerPeriodo } = await import("@/lib/periodo");
    for (const [mes, v] of [["2026-11", 1234.56], ["2026-12", 0]] as const) {
      expect(await vendasNoPeriodo("e1", lerPeriodo({ mes }, AGORA)), mes).toBe(v);
      expect((await competencia(mes)).reduce((s, l) => s + Number(l[2]), 0), mes).toBe(v);
    }
    // Período que corta o mês: a mensalidade conta no dia 05 do mês que ela cobra
    for (const [de, ate, v] of [["2026-11-01", "2026-11-05", 1234.56], ["2026-11-06", "2026-11-30", 0], ["2026-11-05", "2026-11-05", 1234.56], ["2026-10-20", "2026-12-10", 1234.56], ["2026-12-01", "2026-12-31", 0]] as const) {
      expect(await vendasNoPeriodo("e1", lerPeriodo({ de, ate }, AGORA)), `${de} a ${ate}`).toBe(v);
    }
    expect(await vendasNoPeriodo("e1", lerPeriodo({ de: "2026-11-06" }, AGORA))).toBe(0);
    expect(await vendasNoPeriodo("e1", lerPeriodo({ ate: "2026-11-05" }, AGORA))).toBe(1234.56);
    expect(await vendasNoPeriodo("e1", lerPeriodo({ ate: "2026-11-04" }, AGORA))).toBe(0);
  });
});
