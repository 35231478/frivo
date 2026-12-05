/**
 * "PRECISA DE ORÇAMENTO" no SERVIDOR (leva campo 05/12, item 23): grava a marca que vem da fila do aparelho (na
 * atividade: `precisa_orcamento` + `precisa_orcamento_obs`) e deixa no histórico da OS quem marcou e quando (a hora do
 * toque). Atividade concluída (ou cancelada): recusa com a mensagem clara. A mesma marca de novo não grava outra linha.
 * A pendência "Orçamento a fazer" é do escritório (lê estas colunas): não nasce aqui.
 */
import { prisma } from "@/lib/prisma";
import { horarioDoToque } from "@/lib/tecnico/aviso-cliente";
import {
  MSG_ORCAMENTO_CONCLUIDA, MSG_ORCAMENTO_DO_TIPO, acaoHistoricoOrcamento, detalheHistoricoOrcamento, obsOrcamento,
  type OrcamentoTela, type PrecisaOrcamento,
} from "@/lib/tecnico/precisa-orcamento";
import type { ContextoExecucao } from "@/lib/execucao/contexto";
import type { ResultadoAcao } from "@/lib/execucao/acoes";
import type { RelogioAparelho } from "@/lib/execucao/aviso-cliente";

/** O que o retrato da atividade leva para o app */
export async function orcamentoParaRetrato(empresaId: string, atividadeId: string): Promise<OrcamentoTela> {
  const a = await prisma.atividadeOs.findFirst({
    where: { id: atividadeId, empresaId }, select: { precisaOrcamento: true, precisaOrcamentoObs: true, tipoOs: { select: { pedirOrcamentoAoConcluir: true } } },
  });
  return { precisa: !!a?.precisaOrcamento, observacao: a?.precisaOrcamentoObs ?? null, aoConcluir: !!a?.tipoOs?.pedirOrcamentoAoConcluir };
}

export async function marcarPrecisaOrcamento(ctx: ContextoExecucao, d: PrecisaOrcamento, relogio: RelogioAparelho = {}, agora: Date = new Date()): Promise<ResultadoAcao<unknown>> {
  const { empresaId, atividade } = ctx;
  if (atividade.status === "CONCLUIDA" || atividade.status === "CANCELADA") return { ok: false, status: 409, erro: MSG_ORCAMENTO_CONCLUIDA };
  const a = await prisma.atividadeOs.findFirst({
    where: { id: atividade.id, empresaId }, select: { precisaOrcamento: true, precisaOrcamentoObs: true, tipoOs: { select: { pedirOrcamentoAoConcluir: true } } },
  });
  if (!a) return { ok: false, status: 404, erro: "Atividade não encontrada" };
  if (d.marcado && a.tipoOs?.pedirOrcamentoAoConcluir) return { ok: false, status: 409, erro: MSG_ORCAMENTO_DO_TIPO };
  const observacao = d.marcado ? obsOrcamento(d.observacao) : null;
  if (a.precisaOrcamento === d.marcado && (a.precisaOrcamentoObs ?? null) === observacao) {
    return { ok: true, status: 200, dados: { precisa: d.marcado, observacao, jaEstava: true } };
  }
  // A concorrência com a conclusão: só grava na atividade que ainda não foi concluída
  const { count } = await prisma.atividadeOs.updateMany({
    where: { id: atividade.id, empresaId, status: { notIn: ["CONCLUIDA", "CANCELADA"] } },
    data: { precisaOrcamento: d.marcado, precisaOrcamentoObs: observacao },
  });
  if (!count) return { ok: false, status: 409, erro: MSG_ORCAMENTO_CONCLUIDA };
  const { registradoEm } = horarioDoToque(relogio.em, agora.getTime(), relogio.agoraAparelho);
  await prisma.osHistorico.create({
    data: {
      ordemServicoId: atividade.ordemServico.id, usuarioId: ctx.usuarioId, acao: acaoHistoricoOrcamento(d.marcado), criadoEm: registradoEm,
      detalhes: detalheHistoricoOrcamento(atividade.titulo, { marcado: d.marcado, observacao }).slice(0, 1000),
    },
  });
  return { ok: true, status: 200, dados: { precisa: d.marcado, observacao, jaEstava: false } };
}
