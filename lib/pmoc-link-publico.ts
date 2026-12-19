import { prisma } from "@/lib/prisma";

/**
 * SEG-30 (varredura de segurança 18/12): o link público do PMOC (documento e relatório mensal) só abre com o plano
 * publicado e ativo. Antes, o PDF era montado (e guardado no cache por versão) e só depois a situação era conferida:
 * quem tinha o link de um plano em rascunho ou inativado fazia o servidor gerar o PDF a cada chamada, para receber 404.
 * Esta consulta curta vem antes de gerar; a conferência depois de gerar continua (o plano pode mudar no meio).
 */
export async function linkDoPlanoAberto(token: string): Promise<boolean> {
  const p = await prisma.pmoc.findFirst({ where: { tokenPublico: token, ativo: true, status: "PUBLICADO" }, select: { id: true } });
  return !!p;
}
