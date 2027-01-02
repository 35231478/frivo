import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { lerPorPartes } from "@/lib/ler-por-partes";
import { verificarConclusaoOs } from "@/lib/execucao/dados";
import { aoConcluirOs } from "@/lib/os/ao-concluir-server";
import { gerarRelatoriosDaOs } from "@/lib/relatorio-server";
import { estagioAutomatico, statusCorresponde, statusDoEstagio, type StatusOsGravado } from "@/lib/os/status";
import { semDerrubar, sincronizarOcorrenciasDaOs } from "@/lib/pmoc-ocorrencias-auto-server";
import { pendenciaPedidaPeloTecnico, semDerrubarPendencia } from "@/lib/orcamentos/pendencia-server";
import { semDerrubarOcorrencias, sincronizarOcorrenciasDaOs as sincronizarOcorrenciasA34 } from "@/lib/ocorrencias/servidor";

/**
 * Recalcula e GRAVA o status automático da OS depois de qualquer mudança que o afete
 * (atividade criada/editada/excluída/iniciada/concluída, reagendamento, reabertura).
 *
 *  - Ajuste manual ligado ou OS cancelada: não toca em nada (exceção é do usuário);
 *  - Concluída só quando a trava da OS passa (pelo menos 1 equipamento atendido e cada atendido
 *    completo) — se não passar, fica "Em andamento" até resolver;
 *  - Grava as datas de início/conclusão como o ajuste manual já gravava, e anota no histórico
 *    ("Status automático: X → Y") em nome de quem causou a mudança;
 *  - Ao concluir, gera os relatórios da OS (o mesmo efeito da conclusão manual) e deixa o aceite
 *    do cliente PENDENTE ("concluída, aguardando confirmação do cliente").
 *
 * `quando`: a hora do toque no aparelho, quando a mudança veio da fila do app (sem sinal, a fila chega horas depois). A
 * conclusão da OS é a da última visita concluída. Ausente = agora.
 *
 * Idempotente: chamar de novo sem mudança não grava nada. Devolve o status final.
 *
 * Relatório único (b): a cada chamada, o relatório da OS nasce se já há atividade concluída e ele ainda não existe.
 *
 * PMOC (ocorrências automáticas): depois, a OS corretiva ou o chamado de equipamento coberto por plano vigente vira
 * (ou atualiza) a ocorrência do plano — com qualquer status final, inclusive o manual e o cancelado.
 */
export async function sincronizarStatusOs(osId: string, empresaId: string, usuarioId?: string | null, quando?: Date): Promise<string | null> {
  const status = await recalcularStatusOs(osId, empresaId, usuarioId, quando);
  if (status === null) return status;
  // Os quatro só dependem do status gravado acima e não um do outro (cada um com a trava dele): correm juntos. Em fila eram
  // perto de 30 idas ao banco em toda mudança da OS e em toda abertura dela
  await Promise.all([
    // Relatório único (b): o relatório da OS nasce na primeira atividade concluída, sem esperar a OS (idempotente)
    status !== "CANCELADA" ? gerarRelatoriosDaOs(osId, empresaId).catch((e) => console.error("Falha ao abrir o relatório da OS", e)) : null,
    semDerrubar("OS", () => sincronizarOcorrenciasDaOs(osId, empresaId, usuarioId ?? null)),
    // R5: o "Precisa de orçamento" que o técnico marcou no app abre a pendência (em qualquer OS, concluída ou não)
    semDerrubarPendencia(() => pendenciaPedidaPeloTecnico(osId, empresaId)),
    // A34: a situação de cada equipamento nas visitas concluídas e o impedimento abrem, acrescentam ou fecham a Ocorrência
    semDerrubarOcorrencias("OS", () => sincronizarOcorrenciasA34(osId, empresaId, usuarioId ?? null)),
  ]);
  return status;
}

async function recalcularStatusOs(osId: string, empresaId: string, usuarioId?: string | null, quando?: Date): Promise<string | null> {
  const os = await lerPorPartes({
    where: { id: osId, empresaId },
    select: {
      id: true, status: true, statusManual: true, previsaoConclusao: true, dataInicio: true, dataConclusao: true, criadoPorId: true,
      atividades: { select: { status: true, dataAgendada: true, concluidaEm: true } },
      medicaoItens: { select: { medicao: { select: { status: true } } } },
    },
  } satisfies Prisma.OrdemServicoFindFirstArgs, (a) => prisma.ordemServico.findFirst(a), 1);
  if (!os) return null;
  if (os.statusManual || os.status === "CANCELADA") return os.status;

  const estagio = estagioAutomatico({ status: os.status, previsaoConclusao: os.previsaoConclusao, atividades: os.atividades, medicoes: os.medicaoItens.map((m) => m.medicao) });
  if (statusCorresponde(os.status, estagio)) return os.status;

  let alvo: StatusOsGravado = statusDoEstagio(estagio);
  if (alvo === "CONCLUIDA" && !(await verificarConclusaoOs(empresaId, osId)).ok) alvo = "EM_ANDAMENTO";
  if (alvo === os.status) return os.status;

  // Outra visita concluída depois do toque (outro técnico, com sinal): a OS terminou com ela
  const agora = !quando ? new Date() : alvo !== "CONCLUIDA" ? quando
    : new Date(Math.max(quando.getTime(), ...os.atividades.map((a) => (a.status === "CONCLUIDA" && a.concluidaEm && a.concluidaEm.getTime() <= Date.now() ? a.concluidaEm.getTime() : 0))));
  const { count } = await prisma.ordemServico.updateMany({
    // Só grava se ninguém mudou o status no meio (corrida entre duas ações)
    where: { id: osId, status: os.status as StatusOsGravado, statusManual: false },
    data: {
      status: alvo,
      ...((alvo === "EM_ANDAMENTO" || alvo === "CONCLUIDA") && !os.dataInicio && { dataInicio: agora }),
      ...(alvo === "CONCLUIDA" && !os.dataConclusao && { dataConclusao: agora }),
    },
  });
  if (!count) return os.status;

  await prisma.osHistorico.create({
    data: { ordemServicoId: osId, usuarioId: usuarioId ?? os.criadoPorId, acao: "Status automático", detalhes: `${os.status} → ${alvo}`, ...(quando && { criadoEm: agora }) },
  });
  if (alvo === "CONCLUIDA") await aoConcluirOs(osId, empresaId, usuarioId ?? null);
  return alvo;
}
