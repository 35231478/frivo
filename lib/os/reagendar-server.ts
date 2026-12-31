/**
 * O QUE ACONTECE DEPOIS DE REAGENDAR UMA VISITA — um lugar só para o arrastar da Agenda (PATCH /api/ordens/[id]) e o
 * da Linha do tempo (POST /api/linha-do-tempo/mover):
 *  - a data prevista da OS acompanha as visitas (a última não cancelada); OS sem visita com data fica como está;
 *  - os técnicos da visita recebem o push "OS reagendada" (depois da resposta; relê a data gravada);
 *  - o histórico da OS diz para onde foi;
 *  - o status da OS é recalculado pelos fatos.
 */
import { prisma } from "@/lib/prisma";
import { ultimaVisita } from "@/lib/os/visitas";
import { sincronizarStatusOs } from "@/lib/os/sincronizar-status";
import { agendarPush, notificarReagendamento } from "@/lib/push/eventos";

export async function aposReagendarVisita(p: {
  empresaId: string; usuarioId: string; osId: string; atividadeId: string;
  /** A data da visita antes de mover (o push diz "de … para …") */
  dataAnterior: Date | null;
  /** A data prevista atual da OS */
  previsaoAtual: Date | null;
  /** O texto do histórico ("Movida para 15/12/2026 às 10:30") */
  detalhes: string;
  /** Técnicos que entraram na visita na mesma gravação: já recebem "Nova OS" com a data certa */
  novos?: string[];
  /** "OS reagendada" (padrão) */
  acao?: string;
  /** O antes e o depois do que mais mudou na visita (o veículo, na troca de técnico) */
  mudancas?: { campo: string; antes: string; depois: string }[];
}): Promise<void> {
  const visitas = await prisma.atividadeOs.findMany({ where: { ordemServicoId: p.osId }, select: { status: true, dataAgendada: true } });
  const prevista = ultimaVisita(visitas);
  if (prevista && prevista.getTime() !== p.previsaoAtual?.getTime())
    await prisma.ordemServico.update({ where: { id: p.osId }, data: { previsaoConclusao: prevista } });
  agendarPush(() => notificarReagendamento(p.empresaId, p.atividadeId, p.dataAnterior, p.novos));
  await prisma.osHistorico.create({ data: { ordemServicoId: p.osId, usuarioId: p.usuarioId, acao: p.acao ?? "OS reagendada", detalhes: p.detalhes, ...(p.mudancas?.length && { alteracoes: { atividadeId: p.atividadeId, mudancas: p.mudancas } }) } });
  await sincronizarStatusOs(p.osId, p.empresaId, p.usuarioId);
}
