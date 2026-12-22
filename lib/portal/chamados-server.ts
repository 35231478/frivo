import { prisma } from "@/lib/prisma";
import { escopoDasOs } from "@/lib/portal-server";
import { SELECT_OS_PORTAL, type OsLidaPortal } from "@/lib/portal/inicio-server";

/**
 * Caçada PC-1: as OS da lista de Chamados do portal. Os chamados e as visitas EM ABERTO vêm todos; os encerrados
 * (concluídos e cancelados), os `limite` mais recentes. Antes vinham só as `limite` OS mais recentes, e as abas e a busca
 * (que filtram no navegador) perdiam o chamado aberto antigo de quem tem muitas OS (contrato, PMOC): o Início o
 * mostrava "em andamento", a aba "Em aberto" não.
 */
export async function osDaListaDeChamados(
  user: Parameters<typeof escopoDasOs>[0] & { empresaId: string; clienteId: string },
  limite: number,
): Promise<{ ordens: OsLidaPortal[]; encerradasCortadas: boolean }> {
  const base = { empresaId: user.empresaId, clienteId: user.clienteId, ...escopoDasOs(user) };
  const ENCERRADOS = ["CONCLUIDA", "CANCELADA"] as const;
  const [abertas, encerradas] = await Promise.all([
    prisma.ordemServico.findMany({ where: { ...base, status: { notIn: [...ENCERRADOS] } }, select: SELECT_OS_PORTAL, orderBy: { criadoEm: "desc" } }),
    prisma.ordemServico.findMany({ where: { ...base, status: { in: [...ENCERRADOS] } }, select: SELECT_OS_PORTAL, orderBy: { criadoEm: "desc" }, take: limite }),
  ]);
  const ordens = [...abertas, ...encerradas].sort((a, b) => b.criadoEm.getTime() - a.criadoEm.getTime());
  return { ordens, encerradasCortadas: encerradas.length >= limite };
}
