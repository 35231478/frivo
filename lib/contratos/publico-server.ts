import { prisma } from "@/lib/prisma";

/**
 * O contrato é com órgão público ou Sistema S? O cliente marcado como órgão público, ou o contrato que nasceu de uma
 * licitação ganha (o Sistema S licita e não é órgão público). O contrato particular não ganha nada na tela.
 */
export async function contratoPublico(empresaId: string, contratoId: string, cliente: { orgaoPublico: boolean }): Promise<boolean> {
  if (cliente.orgaoPublico) return true;
  return !!(await prisma.licitacao.findFirst({ where: { empresaId, contratoId }, select: { id: true } }));
}
