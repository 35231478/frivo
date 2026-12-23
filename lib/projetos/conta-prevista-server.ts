/**
 * A conta a receber que a obra criou (do plano de recebimento ou da medição): se ainda pode mudar, e o cancelar dela.
 * Fica fora do plano e da medição porque os dois usam, e um chama o outro.
 */
import type { Prisma } from "@prisma/client";
import { registrarEventoCR } from "@/lib/financeiro/conta-receber-server";
import { motivoNaoCancelar, temDocumentoFiscal } from "@/lib/financeiro/conta-receber-gestao";
import { comMesAberto } from "@/lib/financeiro/mes-fechado-server";

type Tx = Prisma.TransactionClient;

export const SELECT_CONTA = {
  id: true, numero: true, status: true, valor: true, valorRecebido: true, dataVencimento: true, projetoDocumento: true, boletoStatus: true,
  excluidaEm: true, lancamentoId: true, _count: { select: { renegociadas: true } }, notasFiscais: { select: { status: true } },
} as const;
export type ContaBanco = Prisma.ContaReceberGetPayload<{ select: typeof SELECT_CONTA }>;
export const viva = (c: ContaBanco) => c.status !== "CANCELADO" && !c.excluidaEm;
/** A conta que já andou (recebida, com recebimento parcial, boleto vivo, nota fiscal, parcelada, em perda): não muda mais pelo plano */
export function motivoContaTravada(c: ContaBanco): string | null {
  if (!viva(c)) return null;
  const m = motivoNaoCancelar({ status: c.status, boletoStatus: c.boletoStatus, excluidaEm: c.excluidaEm, valorRecebido: c.valorRecebido, lancamentoId: c.lancamentoId, renegociacao: c._count.renegociadas > 0, notas: c.notasFiscais });
  if (m) return m;
  return temDocumentoFiscal(c.notasFiscais) ? "A conta já tem nota fiscal." : null;
}

export function cancelarConta(tx: Tx, empresaId: string, contaId: string, motivo: string, usuarioId: string) {
  return comMesAberto(tx, empresaId, { receber: { id: contaId } }, () => cancelarContaSemTrava(tx, empresaId, contaId, motivo, usuarioId));
}

async function cancelarContaSemTrava(tx: Tx, empresaId: string, contaId: string, motivo: string, usuarioId: string) {
  await tx.contaReceber.update({ where: { id: contaId }, data: { status: "CANCELADO", canceladaEm: new Date(), motivoCancelamento: motivo } });
  await registrarEventoCR({ empresaId, contaReceberId: contaId, tipo: "CANCELADA", detalhe: motivo, usuarioId }, tx);
}
