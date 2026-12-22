import { prisma } from "@/lib/prisma";
import { temModulo } from "@/lib/modulos/servidor";

/**
 * Alguém do cliente consegue entrar no portal? O módulo ligado, o portal do cliente ligado e um contato ativo, com senha e
 * sem bloqueio. Sem isso, o link do portal levaria o cliente a um login que ele não tem.
 */
export async function clienteEntraNoPortal(empresaId: string, clienteId: string): Promise<boolean> {
  if (!(await temModulo(empresaId, "portal"))) return false;
  return (await prisma.cliente.count({
    where: { id: clienteId, empresaId, portalAtivo: true, contatosCliente: { some: { ativo: true, senha: { not: null }, acessoBloqueadoEm: null } } },
  })) > 0;
}

/** O mesmo, pelo cliente da OS */
export async function clienteDaOsEntraNoPortal(empresaId: string, osId: string): Promise<boolean> {
  const os = await prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { clienteId: true } });
  return !!os && clienteEntraNoPortal(empresaId, os.clienteId);
}
