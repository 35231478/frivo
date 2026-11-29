/**
 * O PONTO ÚNICO "PAGAR" de uma conta a pagar — preparado para o pagamento pelo próprio sistema via banco parceiro
 * (FUTURO; não implementado). Hoje o pagamento é feito fora (no banco da empresa) e a BAIXA é registrada à mão
 * (Contas a pagar › Registrar pagamento ou baixa em lote).
 *
 * Quando houver o banco parceiro, é AQUI que ele entra:
 *  1. `pagarConta` lê o DESTINO estruturado da conta (`contas_pagar.pagamento_destino`: forma, chave PIX + tipo, ou
 *     banco/agência/conta/tipo, e o titular com o CPF/CNPJ) — o reembolso já nasce com ele;
 *  2. manda ao banco (PIX ou TED), grava o identificador devolvido em `contas_pagar.pagamento_externo_id` e deixa a
 *     conta "em pagamento";
 *  3. a confirmação do banco (webhook) registra o pagamento como a baixa manual faz hoje (`recalcularContaPagar`),
 *     e o reembolso das despesas aparece "Reembolsado em dd/mm" no app do colaborador sozinho (lê o status da conta).
 * Passo a passo e decisões: docs/reembolso-pronto-para-pagar.md (seção "Pagamento pelo banco (futuro)").
 */
import { prisma } from "@/lib/prisma";
import type { DestinoPagamento } from "@/lib/reembolso/pagamento";

export type MeioDePagamento = "MANUAL";
export interface OrdemDePagamento {
  meio: MeioDePagamento;
  contaPagarId: string;
  valor: number;
  destino: DestinoPagamento | null;
  /** O que fazer agora (pagamento manual) */
  instrucao: string;
}

/** Hoje: devolve o que pagar e para onde (a pessoa paga no banco e registra a baixa). Nada é enviado a banco algum. */
export async function pagarConta(empresaId: string, contaPagarId: string): Promise<OrdemDePagamento | null> {
  const c = await prisma.contaPagar.findFirst({ where: { id: contaPagarId, empresaId }, select: { id: true, saldoRestante: true, pagamentoDestino: true, status: true } });
  if (!c || c.status === "PAGO_TOTAL" || c.status === "CANCELADO") return null;
  const destino = (c.pagamentoDestino ?? null) as DestinoPagamento | null;
  return {
    meio: "MANUAL", contaPagarId: c.id, valor: Number(c.saldoRestante), destino,
    instrucao: destino ? "Pague pelo banco da empresa para o destino abaixo e registre o pagamento." : "Sem dados de pagamento: cadastre o PIX ou a conta na ficha do colaborador.",
  };
}
