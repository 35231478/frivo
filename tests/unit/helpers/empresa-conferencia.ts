/**
 * Empresa fictícia da conferência dos números (docs/financeiro/conferencia-numeros.md): três meses de movimento
 * (outubro a dezembro de 2026) calculados à mão antes. Tudo passa pelas funções que as rotas usam (criar, parcelar,
 * baixar, estornar, renegociar, transferir), para o teste conferir o caminho inteiro e não só a soma.
 * Serve ao teste (schema próprio) e aos prints (banco local). "Hoje" é 22/12/2026.
 */
import type { PrismaClient } from "@prisma/client";
import { criarDespesa, dadosDaNovaDespesa, type EntradaNovaDespesa } from "@/lib/financeiro/nova-despesa-server";
import { criarReceita, type EntradaReceita } from "@/lib/financeiro/nova-receita-server";
import { parcelasDaDespesa } from "@/lib/financeiro/nova-despesa";
import { proximoNumeroContaPagar } from "@/lib/financeiro-server";
import { parcelarConta, registrarRecebimento } from "@/lib/financeiro/parcelas-server";
import { estornarPagamentoPagar, registrarPagamentoPagar, type NovoPagamentoPagar } from "@/lib/financeiro/pagamento-pagar-server";
import { criarRepeticaoPagar } from "@/lib/financeiro/conta-pagar-recorrencia-server";
import { regraDaEntrada } from "@/lib/financeiro/recorrencia-receber-server";
import { criarTransferencia, excluirTransferencia } from "@/lib/financeiro/transferencias-server";
import { pagarFatura } from "@/lib/financeiro/fatura-cartao-server";
import { renegociar } from "@/lib/financeiro/renegociacao-server";
import { estornarRecebimento, marcarPerda } from "@/lib/financeiro/perda-estorno-server";
import { executarLotePagar, executarLoteReceber } from "@/lib/financeiro/lote-server";
import { gravarRateio } from "@/lib/financeiro/rateio-receber-server";
import { gravarRateioPagar } from "@/lib/financeiro/rateio-pagar-server";
import { conferirRetencaoAvulsa } from "@/lib/financeiro/retencao-avulsa";
import { movimentar, type Movimentar } from "@/lib/estoque/servidor";
import { gerarComissoesDoOrcamento } from "@/lib/comissoes/servidor";
import { decidirReajuste } from "@/lib/contratos/reajuste-server";

/** 12h de Brasília de 22/12/2026 */
export const AGORA_CONFERENCIA = new Date("2026-12-22T15:00:00.000Z");
const dia = (d: string) => new Date(`${d}T00:00:00.000Z`);
const ok = (r: { ok: boolean; erro?: string }) => { if (!r.ok) throw new Error(r.erro); };

export async function montarEmpresaConferencia(prisma: PrismaClient, p: { empresaId: string; usuarioId: string }) {
  const { empresaId, usuarioId } = p;
  const id = (s: string) => `${empresaId}-${s}`;
  await prisma.cliente.createMany({ data: [
    { id: id("mercado"), empresaId, nome: "Mercado Fictício", cpfCnpj: "11.111.111/0001-11" },
    { id: id("hotel"), empresaId, nome: "Hotel Fictício", cpfCnpj: "22.222.222/0001-22" },
  ] });
  await prisma.contaBancaria.createMany({ data: [
    { id: id("banco"), empresaId, nome: "Banco Fictício", tipo: "CONTA_CORRENTE", padrao: true, saldoInicial: 10000, saldoInicialEm: dia("2026-10-01") },
    { id: id("caixa"), empresaId, nome: "Caixa da loja", tipo: "CAIXA", saldoInicial: 500, saldoInicialEm: dia("2026-10-01") },
    { id: id("cartao"), empresaId, nome: "Cartão Fictício", tipo: "CARTAO_CREDITO", diaFechamento: 25, diaVencimento: 5, contaPagamentoId: id("banco") },
  ] });
  await prisma.categoriaFinanceira.createMany({ data: [
    { id: id("g301"), empresaId, nome: "Receitas de serviços", grupo: true, codigo: "3.01", tipo: "RECEITA" },
    { id: id("g402"), empresaId, nome: "Custos dos serviços", grupo: true, codigo: "4.02", tipo: "DESPESA" },
    { id: id("g403"), empresaId, nome: "Despesas administrativas", grupo: true, codigo: "4.03", tipo: "DESPESA" },
  ] });
  await prisma.categoriaFinanceira.createMany({ data: [
    { id: id("manutencao"), empresaId, nome: "Manutenção", grupoId: id("g301"), tipo: "RECEITA" },
    { id: id("instalacao"), empresaId, nome: "Instalação", grupoId: id("g301"), tipo: "RECEITA" },
    { id: id("projeto"), empresaId, nome: "Projeto", grupoId: id("g301"), tipo: "RECEITA" },
    { id: id("material"), empresaId, nome: "Material", grupoId: id("g402"), tipo: "DESPESA" },
    { id: id("aluguel"), empresaId, nome: "Aluguel", grupoId: id("g403"), tipo: "DESPESA" },
    { id: id("escritorio"), empresaId, nome: "Escritório", grupoId: id("g403"), tipo: "DESPESA" },
  ] });
  await prisma.centroCusto.createMany({ data: [{ id: id("campo"), empresaId, nome: "Campo" }, { id: id("sede"), empresaId, nome: "Sede" }] });

  /* ── Receitas ── */
  const receita = (descricao: string, valor: number, comp: string, venc: string, extra: Partial<EntradaReceita> = {}) => prisma.$transaction((tx) => criarReceita(tx, {
    empresaId, usuarioId, entrada: {
      clienteId: id("mercado"), clienteCnpj: null, descricao, valor, dataCompetencia: dia(comp), dataVencimento: dia(venc),
      categoriaId: id("manutencao"), categoria: "Manutenção", centroCustoId: id("campo"), contaBancariaId: id("banco"), banco: null,
      formaPagamento: "PIX", observacao: null, codigoReferencia: null, nsu: null, ...extra,
    },
  }));
  const receber = (contaId: string, data: string, extra: Partial<Parameters<typeof registrarRecebimento>[1]> = {}) =>
    prisma.$transaction((tx) => registrarRecebimento(tx, { empresaId, contaId, data: dia(data), origem: "MANUAL", usuarioId, contaBancariaId: id("banco"), ...extra }));

  const r1 = await receita("R1 com juros, multa e tarifa", 1000, "2026-10-05", "2026-10-20");
  await receber(r1.id, "2026-10-25", { jurosMulta: 32.34, multa: 20, tarifa: 2.5 });
  const r2 = await receita("R2 com desconto no último dia do mês", 2000, "2026-10-31", "2026-10-31");
  await receber(r2.id, "2026-10-31", { desconto: 50 });
  const r3 = await receita("R3 recebida em parte", 1500, "2026-11-10", "2026-11-10", { clienteId: id("hotel") });
  await receber(r3.id, "2026-11-12", { valor: 600, contaBancariaId: id("caixa") });

  const parcelar = (contaId: string, parcelas: { vencimento: string; valor: number }[]) => prisma.$transaction((tx) => parcelarConta(tx, { empresaId, contaId, parcelas, usuarioId }));
  const r4 = await receita("R4 em 3 parcelas", 1000, "2026-11-15", "2026-11-15");
  const p4 = await parcelar(r4.id, [{ vencimento: "2026-11-15", valor: 333.33 }, { vencimento: "2026-12-15", valor: 333.33 }, { vencimento: "2027-01-15", valor: 333.34 }]);
  await receber(p4[0].id, "2026-11-15");
  const r5 = await receita("R5 com a 3ª parcela cancelada", 900, "2026-12-01", "2026-12-01", { categoriaId: id("instalacao"), categoria: "Instalação" });
  const p5 = await parcelar(r5.id, [{ vencimento: "2026-12-01", valor: 300 }, { vencimento: "2027-01-01", valor: 300 }, { vencimento: "2027-02-01", valor: 300 }]);
  const lote = { empresaId, usuarioId, motivo: "Conferência" };
  await executarLoteReceber({ ...lote, acao: "cancelar", ids: [p5[2].id] } as Parameters<typeof executarLoteReceber>[0]);

  const ret = conferirRetencaoAvulsa({ valorBruto: 10000, aliquotas: { iss: 5, ir: 1.5 } } as Parameters<typeof conferirRetencaoAvulsa>[0], 9350);
  if ("erro" in ret) throw new Error(ret.erro);
  await receita("R6 com ISS e IR retidos", 9350, "2026-11-30", "2026-12-22", { clienteId: id("hotel"), retencao: ret.campos });
  const r7 = await receita("R7 com a baixa estornada", 400, "2026-12-05", "2026-12-05");
  const b7 = await receber(r7.id, "2026-12-05");
  await prisma.$transaction((tx) => estornarRecebimento(tx, { empresaId, contaId: r7.id, recebimentoId: b7.recebimentoId, motivo: "Baixa errada", usuarioId }));
  const r8 = await receita("R8 cancelada", 777, "2026-12-10", "2026-12-10");
  await executarLoteReceber({ ...lote, acao: "cancelar", ids: [r8.id] } as Parameters<typeof executarLoteReceber>[0]);
  const r9 = await receita("R9 renegociada", 800, "2026-10-10", "2026-10-10");
  await prisma.$transaction((tx) => renegociar(tx, { empresaId, contaIds: [r9.id], juros: 40, multa: 16, plano: [{ vencimento: "2026-12-30", valor: 856 }], contaBancariaId: id("banco"), usuarioId }));
  // Feita "hoje": a data de criação vem do relógio da máquina, e não do da conferência
  await prisma.contaReceber.updateMany({ where: { empresaId, renegociadas: { some: {} } }, data: { criadoEm: AGORA_CONFERENCIA } });
  const r10 = await receita("R10 dada como perda", 250, "2026-10-15", "2026-10-15");
  await prisma.$transaction((tx) => marcarPerda(tx, { empresaId, contaId: r10.id, motivo: "Cliente fechou", usuarioId }));
  const r11 = await receita("R11 com rateio de centavos", 100, "2026-12-31", "2026-12-31");
  const centro = (centroCustoId: string, valor: number) => [{ centroCustoId, valor, percentual: 100 }];
  await prisma.$transaction((tx) => gravarRateio(tx, { empresaId, contaId: r11.id, linhas: [
    { categoriaId: id("manutencao"), valor: 33.34, percentual: 33.34, centros: centro(id("campo"), 33.34) },
    { categoriaId: id("instalacao"), valor: 33.33, percentual: 33.33, centros: centro(id("sede"), 33.33) },
    { categoriaId: id("projeto"), valor: 33.33, percentual: 33.33, centros: centro(id("sede"), 33.33) },
  ] }));
  const r12 = await receita("R12 recebida hoje", 123.45, "2026-12-22", "2026-12-22");
  await receber(r12.id, "2026-12-22");

  /* ── Despesas ── */
  const entrada = (descricao: string, valor: number, d: string, extra: Partial<EntradaNovaDespesa> = {}): EntradaNovaDespesa => ({
    favorecido: "Fornecedor Fictício", descricao, valor, dataCompetencia: d, dataVencimento: d,
    categoriaId: id("escritorio"), centroCustoId: id("sede"), contaBancariaId: id("banco"), criadoPorId: usuarioId, ...extra,
  });
  const despesa = (...a: Parameters<typeof entrada>) => prisma.$transaction((tx) => criarDespesa(tx, { empresaId, entrada: entrada(...a) }));
  const pagar = (contaId: string, data: string, valor: number, extra: Partial<NovoPagamentoPagar> = {}) =>
    prisma.$transaction((tx) => registrarPagamentoPagar(tx, { empresaId, contaId, pagamento: { valor, dataPagamento: dia(data), contaBancariaId: id("banco"), usuarioId, ...extra } }));

  const regra = regraDaEntrada({ unidade: "MES", passo: 1, ocorrencias: 4, primeiroVencimento: "2026-10-05" } as Parameters<typeof regraDaEntrada>[0], "2026-10-05");
  const p1 = await prisma.$transaction((tx) => criarRepeticaoPagar(tx, { empresaId, usuarioId, regra, rateio: null, dados: {
    descricao: "P1 aluguel que se repete", valor: 1200, fornecedorId: null, fornecedorNome: "Imobiliária Fictícia", fornecedorCnpj: null, tecnicoId: null, valorEstimado: false,
    categoriaId: id("aluguel"), centroCustoId: id("sede"), contaBancariaId: id("banco"), formaPagamento: "PIX", codigoReferencia: null, observacao: null, projetoId: null,
  } }), { timeout: 20_000 });
  await pagar(p1.contas[0].id, "2026-10-05", 1200);
  await pagar(p1.contas[1].id, "2026-11-05", 1200);
  const p2 = await despesa("P2 paga com juros e multa", 500, "2026-11-05");
  await pagar(p2.id, "2026-11-10", 515, { jurosMulta: 15, multa: 5 });
  const p3 = await despesa("P3 paga com desconto", 800, "2026-11-20", { categoriaId: id("material"), centroCustoId: id("campo") });
  await pagar(p3.id, "2026-11-20", 760, { desconto: 40 });
  const p4p = await despesa("P4 paga em parte", 1000, "2026-12-15", { categoriaId: id("material"), centroCustoId: id("campo") });
  await pagar(p4p.id, "2026-12-15", 300);

  // P5: como a rota da Nova despesa grava o parcelado (todas apontam para a 1ª)
  const p5p = await prisma.$transaction(async (tx) => {
    const numero = await proximoNumeroContaPagar(empresaId, tx);
    const dados = dadosDaNovaDespesa(empresaId, numero, entrada("P5 com a 1ª parcela cancelada", 600, "2026-12-10"));
    const criadas: { id: string }[] = [];
    for (const x of parcelasDaDespesa(numero, [{ vencimento: "2026-12-10", valor: 200 }, { vencimento: "2027-01-10", valor: 200 }, { vencimento: "2027-02-10", valor: 200 }])) {
      const c = await tx.contaPagar.create({ data: { ...dados, ...x, valorPago: 0, saldoRestante: x.valorTotal, ...(criadas[0] && { lancamentoId: criadas[0].id }) } });
      if (!criadas[0]) await tx.contaPagar.update({ where: { id: c.id }, data: { lancamentoId: c.id } });
      criadas.push(c);
    }
    return criadas;
  });
  await executarLotePagar({ ...lote, acao: "cancelar", ids: [p5p[0].id] } as Parameters<typeof executarLotePagar>[0]);

  const p6a = await despesa("P6 no cartão, fatura de novembro", 250, "2026-11-10", { contaBancariaId: id("cartao"), categoriaId: id("material") });
  await pagar(p6a.id, "2026-11-10", 250, { contaBancariaId: id("cartao") });
  const p6b = await despesa("P6 no cartão, depois do fechamento", 120.5, "2026-11-27", { contaBancariaId: id("cartao"), categoriaId: id("material") });
  await pagar(p6b.id, "2026-11-27", 120.5, { contaBancariaId: id("cartao") });
  const p7 = await despesa("P7 com o pagamento estornado", 90, "2026-12-30");
  const g7 = await pagar(p7.id, "2026-12-18", 90);
  await prisma.$transaction((tx) => estornarPagamentoPagar(tx, { empresaId, contaId: p7.id, pagamentoId: g7.pagamento.id, motivo: "Pago errado", usuarioId }));
  const p8 = await despesa("P8 cancelada", 333, "2026-12-12");
  await executarLotePagar({ ...lote, acao: "cancelar", ids: [p8.id] } as Parameters<typeof executarLotePagar>[0]);
  const p9 = await despesa("P9 com rateio", 1000, "2026-12-31", { categoriaId: id("material"), centroCustoId: id("campo") });
  await prisma.$transaction((tx) => gravarRateioPagar(tx, { empresaId, contaId: p9.id, linhas: [
    { categoriaId: id("material"), valor: 700, percentual: 70, centros: centro(id("campo"), 700) },
    { categoriaId: id("escritorio"), valor: 300, percentual: 30, centros: centro(id("sede"), 300) },
  ] }));
  const p10 = await despesa("P10 reembolso ao técnico", 85.4, "2026-12-12", { categoriaId: id("material"), contaBancariaId: id("caixa") });
  await pagar(p10.id, "2026-12-12", 85.4, { contaBancariaId: id("caixa") });

  /* ── Transferências e fatura do cartão ── */
  const transf = { contaOrigemId: id("banco"), contaDestinoId: id("caixa"), descricao: "Troco da loja", observacao: null };
  ok(await criarTransferencia(empresaId, usuarioId, { ...transf, data: "2026-11-01", valor: 1000 } as Parameters<typeof criarTransferencia>[2], AGORA_CONFERENCIA, prisma));
  const t2 = await criarTransferencia(empresaId, usuarioId, { ...transf, data: "2026-11-02", valor: 500 } as Parameters<typeof criarTransferencia>[2], AGORA_CONFERENCIA, prisma);
  ok(t2);
  if (t2.ok) ok(await excluirTransferencia(empresaId, t2.id, usuarioId, AGORA_CONFERENCIA, prisma));
  ok(await pagarFatura(empresaId, usuarioId, id("cartao"), { mes: "2026-12", contaOrigemId: id("banco"), data: "2026-12-05", valor: 250 } as Parameters<typeof pagarFatura>[3], AGORA_CONFERENCIA, prisma));
  return { r3: r3.id, r5: r5.id, r7: r7.id, p4: p4p.id, p5: p5p.map((x) => x.id) };
}

/**
 * A operação: OS com material, horas, despesa de campo e comissão, a obra dela, o estoque e o contrato com reajuste.
 * Fica numa empresa à parte para não mudar os totais da de cima (com `prefixo`, cabe na mesma empresa).
 */
export async function montarOperacaoConferencia(prisma: PrismaClient, p: { empresaId: string; usuarioId: string; prefixo?: string }) {
  const { empresaId, usuarioId } = p;
  const id = (s: string) => `${p.prefixo ?? empresaId}-${s}`;
  await prisma.cliente.create({ data: { id: id("hospital"), empresaId, nome: "Hospital Fictício", cpfCnpj: "33.333.333/0001-33" } });
  await prisma.contaBancaria.create({ data: { id: id("banco"), empresaId, nome: "Banco Fictício", tipo: "CONTA_CORRENTE", padrao: true, saldoInicial: 0, saldoInicialEm: dia("2026-10-01") } });
  // PJ, R$ 4.400,00 por mês, 220 h: R$ 20,00 a hora
  await prisma.tecnico.create({ data: { id: id("tecnico"), empresaId, nome: "Técnico Fictício", cpf: "11122233344", telefone: "11999990000", salario: 4400 } });
  await prisma.colaboradorFolha.create({ data: { empresaId, colaboradorId: id("tecnico"), regime: "PJ", horasMes: 220 } });
  await prisma.produto.createMany({ data: [
    { id: id("gas"), empresaId, nome: "Gás R410A", unidade: "kg", valorPadrao: 90, saldo: 0 },
    { id: id("cobre"), empresaId, nome: "Tubo de cobre", unidade: "m", valorPadrao: 40, saldo: 0 },
  ] });

  /* ── A venda: orçamento de 999,99 com 5% de comissão, que gerou a OS 1 da obra ── */
  await prisma.comissaoRegra.create({ data: { empresaId, quemTipo: "TODOS", papel: "VENDEDOR", sobreTipo: "TODOS_SERVICOS", base: "PERC_VENDA", valor: 5 } });
  await prisma.orcamento.create({ data: {
    id: id("orc"), empresaId, codigo: "ORC-0001", nome: "Troca do compressor", clienteId: id("hospital"), criadoPorId: usuarioId, vendedorId: usuarioId, tokenPublico: id("tok-orc"),
    status: "APROVADO", tipo: "COMUM", totalServicos: 999.99, totalGeral: 999.99,
    servicos: { create: [{ descricao: "Troca do compressor", quantidade: 1, valorUnitario: 999.99, valorTotal: 999.99, ordem: 0 }] },
  } });
  await prisma.ordemServico.createMany({ data: [
    { id: id("os1"), empresaId, numero: "OS-0001", clienteId: id("hospital"), criadoPorId: usuarioId, descricao: "Troca do compressor", orcamentoOrigemId: id("orc") },
    { id: id("os2"), empresaId, numero: "OS-0002", clienteId: id("hospital"), criadoPorId: usuarioId, descricao: "Recarga de gás" },
  ] });
  await prisma.projeto.create({ data: { id: id("obra"), empresaId, clienteId: id("hospital"), numero: "OBR-001", titulo: "Retrofit fictício" } });
  await prisma.projetoOs.create({ data: { empresaId, projetoId: id("obra"), ordemServicoId: id("os1"), origem: "VINCULADA" } });
  await prisma.medicao.create({ data: {
    id: id("med"), empresaId, clienteId: id("hospital"), numero: "FAT-0001", tipo: "ADICIONAL", avulsa: true, status: "APROVADA", valorTotal: 999.99, valorLiquido: 999.99, tokenPublico: id("tok-med"),
    itens: { create: [{ orcamentoId: id("orc"), ordemServicoId: id("os1"), descricao: "Troca do compressor", quantidade: 1, valorUnitario: 999.99, valorTotal: 999.99 }] },
  } });
  const conta = await prisma.contaReceber.create({ data: {
    empresaId, numero: "CR-0001", clienteId: id("hospital"), medicaoId: id("med"), descricao: "Fatura da troca", valor: 999.99, status: "A_RECEBER",
    dataCompetencia: dia("2026-11-20"), dataVencimento: dia("2026-11-20"),
  } });
  await prisma.$transaction((tx) => gerarComissoesDoOrcamento(empresaId, id("orc"), new Date("2026-11-10T15:00:00Z"), { tx }));
  // 333,33 em novembro e o resto no dia 1º de dezembro (dia civil: não volta para novembro)
  for (const [data, valor] of [["2026-11-20", 333.33], ["2026-12-01", 666.66]] as const) {
    await prisma.$transaction((tx) => registrarRecebimento(tx, { empresaId, contaId: conta.id, data: dia(data), origem: "MANUAL", usuarioId, contaBancariaId: id("banco"), valor }));
  }

  /* ── O estoque: pela função que toda tela usa; a data do movimento é a hora em que ele aconteceria ── */
  const mover = async (quando: string, m: Omit<Movimentar, "empresaId" | "usuarioId">) => {
    const r = await movimentar({ empresaId, usuarioId, ...m });
    await prisma.movimentacaoEstoque.update({ where: { id: r.movimentacao!.id }, data: { data: new Date(quando), criadoEm: new Date(quando) } });
  };
  const gas = id("gas"), cobre = id("cobre"), os1 = id("os1"), os2 = id("os2");
  await mover("2026-11-10T13:00:00Z", { produtoId: gas, operacao: "ENTRADA", origem: "COMPRA", valor: 10, custoUnitario: 50 });
  await mover("2026-11-12T13:00:00Z", { produtoId: gas, operacao: "SAIDA", origem: "OS", refId: os1, valor: 4 });
  await mover("2026-11-20T13:00:00Z", { produtoId: gas, operacao: "ENTRADA", origem: "COMPRA", valor: 5, custoUnitario: 60 });
  await mover("2026-11-25T13:00:00Z", { produtoId: gas, operacao: "SAIDA", origem: "OS", refId: os1, valor: 2 });
  // 23h30 de 30/11 em Brasília já é 1º/12 em UTC: é de novembro
  await mover("2026-12-01T02:30:00Z", { produtoId: gas, operacao: "SAIDA", origem: "OS", refId: os2, valor: 1 });
  // Lançado na OS 1 por engano e desfeito depois de uma compra mais cara: a OS volta a zero deste produto
  await mover("2026-11-11T13:00:00Z", { produtoId: cobre, operacao: "ENTRADA", origem: "COMPRA", valor: 20, custoUnitario: 12 });
  await mover("2026-11-12T14:00:00Z", { produtoId: cobre, operacao: "SAIDA", origem: "OS", refId: os1, valor: 10 });
  await mover("2026-11-18T13:00:00Z", { produtoId: cobre, operacao: "ENTRADA", origem: "COMPRA", valor: 10, custoUnitario: 15 });
  await mover("2026-11-19T13:00:00Z", { produtoId: cobre, operacao: "ESTORNO_SAIDA", refId: os1, valor: 10 });

  /* ── Horas (2h30 a R$ 20,00) e despesa de campo da OS 1 ── */
  await prisma.atividadeOs.create({ data: { empresaId, ordemServicoId: os1, titulo: "Execução", status: "CONCLUIDA", tecnicoId: id("tecnico"), iniciadaEm: new Date("2026-11-12T12:00:00Z"), concluidaEm: new Date("2026-11-12T14:30:00Z") } });
  await prisma.despesaCampo.create({ data: { empresaId, ordemServicoId: os1, tecnicoId: id("tecnico"), valor: 85.4, categoria: "COMBUSTIVEL", status: "APROVADA", data: dia("2026-11-12"), usuarioId, pagamento: "EMPRESA", clientId: id("desp") } });

  /* ── O contrato: 1.234,56 com aniversário em dezembro e 5,5% ── */
  await prisma.contrato.create({ data: {
    id: id("contrato"), empresaId, clienteId: id("hospital"), numero: "CT-0001", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", periodicidade: "MENSAL", valorMensal: 1234.56,
    dataInicio: dia("2025-12-10"), dataFim: dia("2027-12-10"), reajusteAtivo: true, reajusteIndice: "PERCENTUAL_FIXO", reajustePercentual: 5.5,
  } });
  for (const [ano, mes] of [[2026, 11], [2026, 12], [2027, 1]] as const) {
    const d = dia(`${ano}-${String(mes).padStart(2, "0")}-10`);
    await prisma.contaReceber.create({ data: {
      empresaId, numero: `CR-CT-${ano}-${mes}`, clienteId: id("hospital"), contratoId: id("contrato"), descricao: "Mensalidade", valor: 1234.56, status: "PREVISTO", refAno: ano, refMes: mes, dataCompetencia: d, dataVencimento: d,
    } });
  }
  await decidirReajuste(empresaId, id("contrato"), { acao: "APLICAR", ano: 2026, valorEsperado: 1234.56 }, usuarioId, AGORA_CONFERENCIA);
}
