/**
 * Contas a Pagar: registrar pagamento (com juros ou multa quando passa do saldo, D11) e estornar pagamento (D10).
 * As regras ficam em lib/financeiro/pagamento-pagar (a tela usa as mesmas). Tudo numa transação, com a conta travada
 * (FOR UPDATE): dois cliques ou duas abas não pagam nem estornam em dobro.
 */
import type { FormaPagamento, Prisma } from "@prisma/client";
import { recalcularContaPagar } from "@/lib/financeiro-server";
import { exigirSemConciliacao } from "@/lib/financeiro/conciliacao-guarda";
import { ErroConta } from "@/lib/financeiro/parcelas-server";
import { ajusteDoTotal, conferirEncargosPagamento, motivoNaoEstornarPagamento, motivoTextoInvalido } from "@/lib/financeiro/pagamento-pagar";
import { comMesAberto, exigirBaixaEmMesAberto } from "@/lib/financeiro/mes-fechado-server";
import { exigirAprovada } from "@/lib/financeiro/aprovacao-pagamento-server";
import { formatarMoeda } from "@/lib/utils";
import { JANELA_DINHEIRO_MS, msgRepetida, REPETIDA } from "@/lib/ao-mesmo-tempo/repetida";

type Tx = Prisma.TransactionClient;

const centavos = (n: number) => Math.round(n * 100) / 100;

/** A conta da empresa, travada para a transação (404 se for de outra empresa ou não existir) */
async function contaTravada(tx: Tx, empresaId: string, contaId: string) {
  await tx.$queryRaw`SELECT id FROM contas_pagar WHERE id = ${contaId} AND empresa_id = ${empresaId} FOR UPDATE`;
  const conta = await tx.contaPagar.findFirst({ where: { id: contaId, empresaId } });
  if (!conta) throw new ErroConta(404, "Registro não encontrado. Atualize a página.");
  return conta;
}

export interface NovoPagamentoPagar {
  valor: number;
  dataPagamento: Date;
  formaPagamento?: FormaPagamento | null;
  /** Nome da conta de onde saiu (cópia para o histórico) */
  banco?: string | null;
  /** A conta bancária de onde saiu (já conferida como da empresa) */
  contaBancariaId?: string | null;
  comprovante?: string | null;
  observacao?: string | null;
  /** D11: a diferença acima do saldo que a pessoa confirmou na tela como juros ou multa */
  jurosMulta?: number | null;
  /** PR D: a parte de `jurosMulta` que é multa */
  multa?: number | null;
  /** PR D: o desconto do fornecedor na quitação (sai do total da conta) */
  desconto?: number | null;
  /** Quem informou (Financeiro › Histórico); nulo = o Frivo */
  usuarioId?: string | null;
  /** A pessoa informou na tela: o mesmo valor, na mesma data e na mesma conta, já registrado hoje, é recusado com quem e a hora */
  conferirRepetida?: boolean;
  /** A despesa de campo paga com o dinheiro da empresa: já saiu na rua e tem a aprovação dela (Aprovar despesas) */
  aprovadaNoCampo?: boolean;
  /** Veio de uma linha do extrato do banco: entra mesmo com a data dentro de um mês fechado */
  peloExtrato?: boolean;
}

/**
 * Registra um pagamento. Até o saldo: como sempre. Acima do saldo (D11): a diferença entra como juros ou multa, soma ao
 * total da conta e o pagamento quita a conta. A diferença precisa vir confirmada (`jurosMulta` igual ao que o servidor
 * calcula): se o saldo mudou desde que a tela abriu, recusa em vez de lançar juros que ninguém viu. PR D: com desconto,
 * só na quitação; o desconto sai do total da conta (`conferirEncargosPagamento`).
 */
export async function registrarPagamentoPagar(tx: Tx, p: { empresaId: string; contaId: string; pagamento: NovoPagamentoPagar }) {
  if (!p.pagamento.peloExtrato) await exigirBaixaEmMesAberto(tx, p.empresaId, p.pagamento.dataPagamento);
  return comMesAberto(tx, p.empresaId, { pagar: { id: p.contaId } }, () => registrarPagamentoPagarSemTrava(tx, p));
}

async function registrarPagamentoPagarSemTrava(tx: Tx, p: { empresaId: string; contaId: string; pagamento: NovoPagamentoPagar }) {
  const conta = await contaTravada(tx, p.empresaId, p.contaId);
  if (conta.status === "CANCELADO") throw new ErroConta(400, "Conta cancelada");
  const d = p.pagamento;
  // Aprovar pagamento: com a exigência ligada, a baixa só sai da aprovada, por qualquer caminho
  if (!d.aprovadaNoCampo) await exigirAprovada(tx, p.empresaId, conta.id);
  if (d.conferirRepetida && Number(conta.saldoRestante) > 0) {
    const igual = await tx.pagamentoContaPagar.findFirst({
      where: {
        contaPagarId: conta.id, estornadoEm: null, valor: d.valor, dataPagamento: d.dataPagamento, contaBancariaId: d.contaBancariaId || null,
        criadoEm: { gte: new Date(Date.now() - JANELA_DINHEIRO_MS) },
      },
      orderBy: { criadoEm: "desc" }, select: { criadoEm: true, usuario: { select: { nome: true } } },
    });
    if (igual) throw new ErroConta(409, msgRepetida(`Pagamento de ${formatarMoeda(d.valor)}`, igual.usuario?.nome, igual.criadoEm), { ...REPETIDA });
  }
  const conferido = conferirEncargosPagamento(d.valor, Number(conta.saldoRestante), d);
  if ("erro" in conferido) throw new ErroConta(conferido.status, conferido.erro);
  const { jurosMulta: juros, multa, desconto } = conferido.partes;
  const pagamento = await tx.pagamentoContaPagar.create({
    data: {
      contaPagarId: conta.id,
      valor: d.valor,
      dataPagamento: d.dataPagamento,
      formaPagamento: d.formaPagamento || null,
      banco: d.banco || null,
      contaBancariaId: d.contaBancariaId || null,
      comprovante: d.comprovante || null,
      observacao: d.observacao || null,
      jurosMulta: juros > 0 ? juros : null,
      multa,
      desconto,
      usuarioId: d.usuarioId ?? null,
    },
  });
  const ajuste = ajusteDoTotal({ jurosMulta: juros, desconto });
  if (ajuste !== 0) await tx.contaPagar.update({ where: { id: conta.id }, data: { valorTotal: centavos(Number(conta.valorTotal) + ajuste) } });
  const atualizada = await recalcularContaPagar(conta.id, tx);
  return { conta: atualizada, pagamento, jurosMulta: juros, multa, desconto };
}

/**
 * Estorna um pagamento (D10). O pagamento fica no histórico (estornado, com quem, quando e o motivo) e sai das somas;
 * os juros ou a multa que ele somou ao total saem junto, e o desconto que tirou volta (PR D). Saldo e status voltam pela regra de sempre.
 */
export function estornarPagamentoPagar(tx: Tx, p: { empresaId: string; contaId: string; pagamentoId: string; motivo: string; usuarioId?: string | null; desfazerConciliacao?: boolean; ofereceDesfazer?: boolean }) {
  return comMesAberto(tx, p.empresaId, { pagar: { id: p.contaId } }, () => estornarPagamentoPagarSemTrava(tx, p));
}

async function estornarPagamentoPagarSemTrava(tx: Tx, p: { empresaId: string; contaId: string; pagamentoId: string; motivo: string; usuarioId?: string | null; desfazerConciliacao?: boolean; ofereceDesfazer?: boolean }) {
  const invalido = motivoTextoInvalido(p.motivo, "o motivo do estorno");
  if (invalido) throw new ErroConta(400, invalido);
  const motivo = p.motivo.trim().slice(0, 500);
  const conta = await contaTravada(tx, p.empresaId, p.contaId);
  const pg = await tx.pagamentoContaPagar.findFirst({ where: { id: p.pagamentoId, contaPagarId: conta.id } });
  const bloqueio = motivoNaoEstornarPagamento(conta, pg);
  if (bloqueio) throw new ErroConta(pg ? 409 : 404, bloqueio);
  // Conciliado com o extrato do banco: recusa, ou desfaz a conciliação na mesma transação (lib/financeiro/conciliacao-guarda)
  await exigirSemConciliacao(tx, {
    empresaId: p.empresaId, usuarioId: p.usuarioId, alvo: { pagamentos: [pg!.id] }, acao: "estornar",
    desfazer: p.desfazerConciliacao, oferecerDesfazer: p.ofereceDesfazer,
  });
  // Trava contra estorno duplo: só um pedido marca
  const ok = await tx.pagamentoContaPagar.updateMany({
    where: { id: pg!.id, estornadoEm: null },
    data: { estornadoEm: new Date(), motivoEstorno: motivo, estornadoPorId: p.usuarioId ?? null },
  });
  if (ok.count !== 1) throw new ErroConta(409, "Este pagamento já foi estornado. Atualize a página.");
  const juros = Number(pg!.jurosMulta ?? 0);
  const ajuste = ajusteDoTotal(pg!);
  if (ajuste !== 0) {
    await tx.contaPagar.update({ where: { id: conta.id }, data: { valorTotal: Math.max(0, centavos(Number(conta.valorTotal) - ajuste)) } });
  }
  const atualizada = await recalcularContaPagar(conta.id, tx);
  return { conta: atualizada, valor: Number(pg!.valor), jurosMulta: juros, desconto: Number(pg!.desconto ?? 0) };
}
