/**
 * Prova dos relatórios (docs/financeiro/prova-mes/): um mês só, março de 2027, com todos os casos (retenção, desconto,
 * juros e multa, perda, estorno, parcial, transferência e cartão) e as contas que mudam de mês entre caixa e
 * competência. A conta à mão está na planilha docs/financeiro/prova-mes/prova-marco-2027.xlsx; o teste compara cada
 * relatório com ela. Tudo passa pelas funções que as rotas usam. "Hoje" é 20/03/2027, 12h de Brasília.
 */
import type { PrismaClient } from "@prisma/client";
import { criarDespesa, type EntradaNovaDespesa } from "@/lib/financeiro/nova-despesa-server";
import { criarReceita, type EntradaReceita } from "@/lib/financeiro/nova-receita-server";
import { registrarRecebimento } from "@/lib/financeiro/parcelas-server";
import { estornarPagamentoPagar, registrarPagamentoPagar, type NovoPagamentoPagar } from "@/lib/financeiro/pagamento-pagar-server";
import { criarTransferencia } from "@/lib/financeiro/transferencias-server";
import { pagarFatura } from "@/lib/financeiro/fatura-cartao-server";
import { estornarRecebimento, marcarPerda } from "@/lib/financeiro/perda-estorno-server";
import { conferirRetencaoAvulsa } from "@/lib/financeiro/retencao-avulsa";

/** 12h de Brasília de 20/03/2027 */
export const AGORA_PROVA = new Date("2027-03-20T15:00:00.000Z");
const dia = (d: string) => new Date(`${d}T00:00:00.000Z`);
const ok = (r: { ok: boolean; erro?: string }) => { if (!r.ok) throw new Error(r.erro); };

export async function montarEmpresaProva(prisma: PrismaClient, p: { empresaId: string; usuarioId: string }) {
  const { empresaId, usuarioId } = p;
  const id = (s: string) => `${empresaId}-${s}`;
  await prisma.cliente.createMany({ data: [
    { id: id("condominio"), empresaId, nome: "Condomínio Fictício", cpfCnpj: "44.444.444/0001-44" },
    { id: id("clinica"), empresaId, nome: "Clínica Fictícia", cpfCnpj: "55.555.555/0001-55" },
  ] });
  await prisma.contaBancaria.createMany({ data: [
    { id: id("banco"), empresaId, nome: "Banco Fictício", tipo: "CONTA_CORRENTE", padrao: true, saldoInicial: 20000, saldoInicialEm: dia("2027-03-01") },
    { id: id("caixa"), empresaId, nome: "Caixa da loja", tipo: "CAIXA", saldoInicial: 1000, saldoInicialEm: dia("2027-03-01") },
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
    { id: id("material"), empresaId, nome: "Material", grupoId: id("g402"), tipo: "DESPESA" },
    { id: id("aluguel"), empresaId, nome: "Aluguel", grupoId: id("g403"), tipo: "DESPESA" },
    { id: id("escritorio"), empresaId, nome: "Escritório", grupoId: id("g403"), tipo: "DESPESA" },
  ] });
  await prisma.centroCusto.createMany({ data: [{ id: id("campo"), empresaId, nome: "Campo" }, { id: id("sede"), empresaId, nome: "Sede" }] });
  const MANUT = { categoriaId: id("manutencao"), categoria: "Manutenção" };
  const INST = { categoriaId: id("instalacao"), categoria: "Instalação" };

  /* ── Receitas ── */
  const receita = (descricao: string, valor: number, comp: string, venc: string, extra: Partial<EntradaReceita> = {}) => prisma.$transaction((tx) => criarReceita(tx, {
    empresaId, usuarioId, entrada: {
      clienteId: id("condominio"), clienteCnpj: null, descricao, valor, dataCompetencia: dia(comp), dataVencimento: dia(venc),
      ...MANUT, centroCustoId: id("campo"), contaBancariaId: id("banco"), banco: null,
      formaPagamento: "PIX", observacao: null, codigoReferencia: null, nsu: null, ...extra,
    },
  }));
  const receber = (contaId: string, data: string, extra: Partial<Parameters<typeof registrarRecebimento>[1]> = {}) =>
    prisma.$transaction((tx) => registrarRecebimento(tx, { empresaId, contaId, data: dia(data), origem: "MANUAL", usuarioId, contaBancariaId: id("banco"), ...extra }));

  const ret = conferirRetencaoAvulsa({ valorBruto: 10000, aliquotas: { iss: 5, ir: 1.5 } } as Parameters<typeof conferirRetencaoAvulsa>[0], 9350);
  if ("erro" in ret) throw new Error(ret.erro);
  const r1 = await receita("R1 com ISS e IR retidos", 9350, "2027-03-05", "2027-03-15", { clienteId: id("clinica"), retencao: ret.campos });
  await receber(r1.id, "2027-03-15");
  const r2 = await receita("R2 recebida com desconto", 2000, "2027-03-03", "2027-03-10", INST);
  await receber(r2.id, "2027-03-10", { desconto: 100 });
  const r3 = await receita("R3 recebida com juros e multa", 1500, "2027-03-01", "2027-03-05");
  await receber(r3.id, "2027-03-12", { jurosMulta: 45, multa: 30 });
  const r4 = await receita("R4 dada como perda", 800, "2027-03-02", "2027-03-04");
  await prisma.$transaction((tx) => marcarPerda(tx, { empresaId, contaId: r4.id, motivo: "Cliente encerrou as atividades", usuarioId }));
  const r5 = await receita("R5 com a baixa estornada", 600, "2027-03-06", "2027-03-08");
  const b5 = await receber(r5.id, "2027-03-08");
  await prisma.$transaction((tx) => estornarRecebimento(tx, { empresaId, contaId: r5.id, recebimentoId: b5.recebimentoId, motivo: "Cheque devolvido", usuarioId }));
  const r6 = await receita("R6 recebida em parte", 3000, "2027-03-10", "2027-03-15", { ...INST, clienteId: id("clinica") });
  await receber(r6.id, "2027-03-16", { valor: 1200, contaBancariaId: id("caixa") });
  await receita("R7 a vencer", 2500, "2027-03-20", "2027-03-30");
  await receita("R8 vence hoje", 700, "2027-03-18", "2027-03-20", INST);
  const r9 = await receita("R9 de fevereiro, recebida em março", 1100, "2027-02-25", "2027-03-05");
  await receber(r9.id, "2027-03-05");
  await receita("R10 de março, vence em abril", 1800, "2027-03-19", "2027-04-10", INST);

  /* ── Despesas ── */
  const entrada = (descricao: string, valor: number, comp: string, venc: string, extra: Partial<EntradaNovaDespesa> = {}): EntradaNovaDespesa => ({
    favorecido: "Fornecedor Fictício", descricao, valor, dataCompetencia: comp, dataVencimento: venc,
    categoriaId: id("escritorio"), centroCustoId: id("sede"), contaBancariaId: id("banco"), criadoPorId: usuarioId, ...extra,
  });
  const despesa = (...a: Parameters<typeof entrada>) => prisma.$transaction((tx) => criarDespesa(tx, { empresaId, entrada: entrada(...a) }));
  const pagar = (contaId: string, data: string, valor: number, extra: Partial<NovoPagamentoPagar> = {}) =>
    prisma.$transaction((tx) => registrarPagamentoPagar(tx, { empresaId, contaId, pagamento: { valor, dataPagamento: dia(data), contaBancariaId: id("banco"), usuarioId, ...extra } }));
  const MATERIAL = { categoriaId: id("material"), centroCustoId: id("campo") };

  const p1 = await despesa("P1 aluguel", 3000, "2027-03-01", "2027-03-05", { categoriaId: id("aluguel") });
  await pagar(p1.id, "2027-03-05", 3000);
  const p2 = await despesa("P2 paga com juros e multa", 1000, "2027-03-01", "2027-03-10");
  await pagar(p2.id, "2027-03-15", 1040, { jurosMulta: 40, multa: 20 });
  const p3 = await despesa("P3 paga antes, com desconto", 2000, "2027-03-04", "2027-03-20", MATERIAL);
  await pagar(p3.id, "2027-03-12", 1940, { desconto: 60 });
  const p4 = await despesa("P4 paga em parte", 1500, "2027-03-08", "2027-03-18", MATERIAL);
  await pagar(p4.id, "2027-03-18", 500);
  const p5 = await despesa("P5 com o pagamento estornado", 400, "2027-03-10", "2027-03-11");
  const g5 = await pagar(p5.id, "2027-03-11", 400);
  await prisma.$transaction((tx) => estornarPagamentoPagar(tx, { empresaId, contaId: p5.id, pagamentoId: g5.pagamento.id, motivo: "Pago em duplicidade", usuarioId }));
  const p6a = await despesa("P6a no cartão em fevereiro", 300, "2027-02-20", "2027-02-20", { ...MATERIAL, contaBancariaId: id("cartao") });
  await pagar(p6a.id, "2027-02-20", 300, { contaBancariaId: id("cartao") });
  const p6b = await despesa("P6b no cartão em março", 450, "2027-03-10", "2027-03-10", { ...MATERIAL, contaBancariaId: id("cartao") });
  await pagar(p6b.id, "2027-03-10", 450, { contaBancariaId: id("cartao") });
  await despesa("P7 a vencer", 900, "2027-03-15", "2027-03-25");
  const p8 = await despesa("P8 de fevereiro, paga em março", 700, "2027-02-20", "2027-03-03");
  await pagar(p8.id, "2027-03-03", 700);
  const p9 = await despesa("P9 paga pelo Caixa", 150, "2027-03-14", "2027-03-14", { ...MATERIAL, contaBancariaId: id("caixa") });
  await pagar(p9.id, "2027-03-14", 150, { contaBancariaId: id("caixa") });
  await despesa("P10 vence hoje", 250, "2027-03-20", "2027-03-20");

  /* ── Transferência e fatura do cartão ── */
  ok(await criarTransferencia(empresaId, usuarioId, { contaOrigemId: id("banco"), contaDestinoId: id("caixa"), descricao: "Troco da loja", observacao: null, data: "2027-03-02", valor: 2000 } as Parameters<typeof criarTransferencia>[2], AGORA_PROVA, prisma));
  ok(await pagarFatura(empresaId, usuarioId, id("cartao"), { mes: "2027-03", contaOrigemId: id("banco"), data: "2027-03-05", valor: 300 } as Parameters<typeof pagarFatura>[3], AGORA_PROVA, prisma));
}
