import { prisma } from "@/lib/prisma";
import { escopoDasOs } from "@/lib/portal-server";
import type { PortalSession } from "@/lib/auth-portal";
import { rotuloDaPendencia, servicoDaOs } from "@/lib/os/aceite";

export interface ServicoDaReclamacao { id: string; numero: string; /** "OS-123 · 05/11 · Manutenção corretiva" */ rotulo: string; unidadeId: string | null; equipamentoId: string | null }

/**
 * O serviço concluído de que o cliente reclama ("Registrar reclamação" no chamado). Só a OS que o contato vê no portal: a
 * do cliente dele, dos locais dele e, para quem só abre chamados, a que ele abriu. Fora disso, null, sem dizer que existe.
 */
export async function servicoDaReclamacao(user: PortalSession["user"], osId: string): Promise<ServicoDaReclamacao | null> {
  const os = await prisma.ordemServico.findFirst({
    where: { id: osId, empresaId: user.empresaId, clienteId: user.clienteId, status: "CONCLUIDA", ...escopoDasOs(user) },
    select: {
      id: true, numero: true, chamadoNumero: true, dataConclusao: true, descricao: true, unidadeId: true, equipamentoId: true,
      atividades: { where: { status: { not: "CANCELADA" } }, orderBy: { criadoEm: "asc" }, select: { tipoOs: { select: { nome: true } } } },
    },
  });
  if (!os) return null;
  const numero = os.chamadoNumero ?? os.numero;
  return {
    id: os.id, numero, unidadeId: os.unidadeId, equipamentoId: os.equipamentoId,
    rotulo: rotuloDaPendencia({ numero, concluidaEm: os.dataConclusao, servico: servicoDaOs(os.atividades.map((a) => a.tipoOs?.nome), os.descricao) }),
  };
}
