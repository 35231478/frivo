import { prisma } from "@/lib/prisma";
import { filtroOrdens, type QuemVe } from "@/lib/escopo/proprios";
import { visitasPorCliente, type ResumoVisitas } from "@/lib/clientes/visitas";

/**
 * Primeira visita, última visita e total de visitas dos clientes pedidos (lib/clientes/visitas), numa consulta.
 * Sempre da empresa da sessão. Quem tem "Ver só os próprios" em OS conta só as OS dele (nada do volume dos outros).
 */
export async function visitasDosClientes(empresaId: string, clienteIds: string[], quem?: QuemVe | null): Promise<Map<string, ResumoVisitas>> {
  if (!clienteIds.length) return new Map();
  const linhas = await prisma.atividadeOs.findMany({
    where: { empresaId, status: "CONCLUIDA", ordemServico: { empresaId, clienteId: { in: clienteIds }, ...filtroOrdens(quem) } },
    select: { concluidaEm: true, dataAgendada: true, ordemServico: { select: { clienteId: true } } },
  });
  return visitasPorCliente(linhas.map((l) => ({ clienteId: l.ordemServico.clienteId, concluidaEm: l.concluidaEm, dataAgendada: l.dataAgendada })));
}
