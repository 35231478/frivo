/**
 * O que a tela de integração bancária mostra da conversa com o banco: o último aviso de pagamento (webhook) e a
 * última falha (teste de conexão ou conferência), com a causa. A falha some no próximo sucesso. Só a integração da
 * empresa de quem chamou; nunca grava segredo.
 */
import { prisma } from "@/lib/prisma";
import type { IdBancoCobranca } from "@/lib/bancos/registro";

const LIMITE_CAUSA = 300;

/** Sucesso (erro = null) limpa a falha; falha guarda a causa (curta) e quando */
export async function registrarConversaComBanco(empresaId: string, erro: string | null, agora: Date = new Date(), banco: IdBancoCobranca = "INTER") {
  // Os outros bancos ficam em integracoes_bancarias; o Inter, onde sempre esteve
  const tabela: any = banco === "INTER" ? prisma.integracaoInter : prisma.integracaoBancaria;
  const onde = banco === "INTER" ? { empresaId } : { empresaId, banco };
  if (erro === null) {
    await tabela.updateMany({ where: { ...onde, ultimoErro: { not: null } }, data: { ultimoErro: null, ultimoErroEm: null } });
    return;
  }
  await tabela.updateMany({ where: onde, data: { ultimoErro: erro.slice(0, LIMITE_CAUSA), ultimoErroEm: agora } });
}

/** O banco avisou um pagamento: quando e o que foi ("boleto pago CR-939") */
export async function registrarAvisoDoBanco(empresaId: string, texto: string, agora: Date = new Date(), banco: IdBancoCobranca = "INTER") {
  const data = { ultimoAvisoEm: agora, ultimoAvisoTexto: texto.slice(0, 120) };
  if (banco === "INTER") await prisma.integracaoInter.updateMany({ where: { empresaId }, data });
  else await prisma.integracaoBancaria.updateMany({ where: { empresaId, banco }, data });
}

/** O texto do aviso pela conferência da conta avisada */
export function textoDoAviso(conferencia: string | null, numero: string | null): string {
  const n = numero ? ` ${numero}` : "";
  if (conferencia === "PAGO") return `boleto pago${n}`;
  if (conferencia === "CANCELADO") return `boleto cancelado${n}`;
  if (conferencia === "VENCIDO") return `boleto vencido${n}`;
  return `aviso conferido${n}`;
}
