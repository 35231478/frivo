import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

type Cliente = Prisma.TransactionClient | typeof prisma;

/**
 * A linha do tempo da despesa (conta_pagar_eventos), como `registrarEventoCR` da receita: só o que não tem outro
 * registro (EDITADA, CANCELADA; C5: DUPLICIDADE_CONFERIDA, o "Não são duplicadas"; FOLHA, a conta que nasceu da folha do mês; IMPORTADA, o saldo de uma parcela que veio por planilha; ANEXO_ADICIONADO e ANEXO_REMOVIDO). Lida pelo Financeiro › Histórico. Não grava nada quando a edição não mudou nada.
 */
export async function registrarEventoCP(
  e: { empresaId: string; contaPagarId: string; tipo: "EDITADA" | "CANCELADA" | "EXCLUIDA" | "DESCANCELADA" | "DUPLICIDADE_CONFERIDA" | "FOLHA" | "IMPORTADA" | "APROVADA" | "RECUSADA" | "VOLTOU_APROVACAO" | "ANEXO_ADICIONADO" | "ANEXO_REMOVIDO"; detalhe?: string | null; usuarioId?: string | null },
  db: Cliente = prisma,
) {
  if (e.tipo === "EDITADA" && !e.detalhe?.trim()) return;
  await db.contaPagarEvento.create({
    data: { empresaId: e.empresaId, contaPagarId: e.contaPagarId, tipo: e.tipo, detalhe: e.detalhe?.trim() || null, usuarioId: e.usuarioId ?? null },
  });
}
