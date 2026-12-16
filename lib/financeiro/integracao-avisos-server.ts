/**
 * O que a tela de integração bancária mostra da conversa com o banco: o último aviso de pagamento (webhook) e a
 * última falha (teste de conexão ou conferência), com a causa. A falha some no próximo sucesso. Só a integração da
 * empresa de quem chamou; nunca grava segredo.
 */
import { prisma } from "@/lib/prisma";

const LIMITE_CAUSA = 300;

/** Sucesso (erro = null) limpa a falha; falha guarda a causa (curta) e quando */
export async function registrarConversaComBanco(empresaId: string, erro: string | null, agora: Date = new Date()) {
  if (erro === null) {
    await prisma.integracaoInter.updateMany({ where: { empresaId, ultimoErro: { not: null } }, data: { ultimoErro: null, ultimoErroEm: null } });
    return;
  }
  await prisma.integracaoInter.updateMany({ where: { empresaId }, data: { ultimoErro: erro.slice(0, LIMITE_CAUSA), ultimoErroEm: agora } });
}

/** O banco avisou um pagamento: quando e o que foi ("boleto pago CR-939") */
export async function registrarAvisoDoBanco(empresaId: string, texto: string, agora: Date = new Date()) {
  await prisma.integracaoInter.updateMany({ where: { empresaId }, data: { ultimoAvisoEm: agora, ultimoAvisoTexto: texto.slice(0, 120) } });
}

/** O texto do aviso pela conferência da conta avisada */
export function textoDoAviso(conferencia: string | null, numero: string | null): string {
  const n = numero ? ` ${numero}` : "";
  if (conferencia === "PAGO") return `boleto pago${n}`;
  if (conferencia === "CANCELADO") return `boleto cancelado${n}`;
  if (conferencia === "VENCIDO") return `boleto vencido${n}`;
  return `aviso conferido${n}`;
}
