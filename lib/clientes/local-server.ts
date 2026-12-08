import { prisma } from "@/lib/prisma";

/**
 * Locais do cliente (anotação do Edione, 07/12): o contato responsável por um local é um contato ATIVO do mesmo
 * cliente e da mesma empresa. As rotas de local (criar e editar) recusam qualquer outro.
 */
export async function contatoDoCliente(contatoId: string, clienteId: string, empresaId: string): Promise<boolean> {
  const c = await prisma.contatoCliente.findFirst({ where: { id: contatoId, clienteId, empresaId, ativo: true }, select: { id: true } });
  return !!c;
}
