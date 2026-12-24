/**
 * "PRECISA DE ORÇAMENTO" no SERVIDOR (leva campo 05/12, item 23): grava a marca que vem da fila do aparelho e deixa no
 * histórico da OS quem marcou e quando (a hora do toque). Atividade concluída (ou cancelada): recusa com a mensagem
 * clara. A mesma marca de novo não grava outra linha.
 *
 * UM JEITO SÓ com o R5 (a pendência "Orçamento a fazer", lib/orcamentos/pendencia*):
 *  - as colunas são as do R5 (`precisa_orcamento`, `precisa_orcamento_obs`, `precisa_orcamento_em`), gravadas pelo
 *    contrato dele (`camposDoPedidoDoTecnico`: marcar grava o instante; desmarcar limpa os três);
 *  - o tipo que pede orçamento ao concluir é o do R5 (`TipoOs.pedirOrcamento`, regra `pedeOrcamento`: só "Sim");
 *  - marcado, abre a pendência pelo caminho do R5 (`pendenciaPedidaPeloTecnico`, o mesmo que sincronizar-status
 *    chama), sem derrubar a gravação; desmarcar não fecha a pendência que já nasceu (o escritório dispensa com motivo).
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { lerMedidas } from "@/lib/tecnico/medidas";
import { horarioDoToque } from "@/lib/tecnico/aviso-cliente";
import {
  MSG_ORCAMENTO_CONCLUIDA, MSG_ORCAMENTO_DO_TIPO, acaoHistoricoOrcamento, detalheHistoricoOrcamento, obsOrcamento, orcamentoPelaSituacaoDoTipo,
  type OrcamentoTela, type PrecisaOrcamento,
} from "@/lib/tecnico/precisa-orcamento";
import { camposDoPedidoDoTecnico, pedeOrcamento } from "@/lib/orcamentos/pendencia";
import { pendenciaPedidaPeloTecnico, semDerrubarPendencia } from "@/lib/orcamentos/pendencia-server";
import type { ContextoExecucao } from "@/lib/execucao/contexto";
import type { ResultadoAcao } from "@/lib/execucao/acoes";
import type { RelogioAparelho } from "@/lib/execucao/aviso-cliente";

const SELECT_ORCAMENTO = { precisaOrcamento: true, precisaOrcamentoObs: true, medidasOrcamento: true, tipoOs: { select: { pedirOrcamento: true } } } as const;

/**
 * O que o retrato da atividade leva para o app (o aparelho guarda: vale sem sinal). Item 4 (2ª rodada): `pelaSituacao`
 * = o tipo da OS quer "Precisa de orçamento" já marcado no Concluir quando algum equipamento ficou em Atenção ou Parado
 */
export async function orcamentoParaRetrato(empresaId: string, atividadeId: string): Promise<OrcamentoTela> {
  const a = await prisma.atividadeOs.findFirst({
    where: { id: atividadeId, empresaId },
    select: { ...SELECT_ORCAMENTO, tipoOs: { select: { pedirOrcamento: true, orcamentoPelaSituacao: true } } },
  });
  return {
    precisa: !!a?.precisaOrcamento, observacao: a?.precisaOrcamentoObs ?? null, medidas: lerMedidas(a?.medidasOrcamento), aoConcluir: pedeOrcamento(a?.tipoOs),
    pelaSituacao: orcamentoPelaSituacaoDoTipo(a?.tipoOs),
  };
}

export async function marcarPrecisaOrcamento(ctx: ContextoExecucao, d: PrecisaOrcamento, relogio: RelogioAparelho = {}, agora: Date = new Date()): Promise<ResultadoAcao<unknown>> {
  const { empresaId, atividade } = ctx;
  if (atividade.status === "CONCLUIDA" || atividade.status === "CANCELADA") return { ok: false, status: 409, erro: MSG_ORCAMENTO_CONCLUIDA };
  const a = await prisma.atividadeOs.findFirst({ where: { id: atividade.id, empresaId }, select: SELECT_ORCAMENTO });
  if (!a) return { ok: false, status: 404, erro: "Atividade não encontrada. Atualize a página." };
  const observacao = d.marcado ? obsOrcamento(d.observacao) : null;
  const antes = lerMedidas(a.medidasOrcamento);
  const medidas = !d.marcado ? [] : d.medidas ?? antes;
  // O tipo já pede orçamento ao concluir (vistoria): marcar sem nada escrito nem medido não diz nada de novo
  if (d.marcado && !observacao && !medidas.length && pedeOrcamento(a.tipoOs)) return { ok: false, status: 409, erro: MSG_ORCAMENTO_DO_TIPO };
  if (a.precisaOrcamento === d.marcado && (a.precisaOrcamentoObs ?? null) === observacao && JSON.stringify(antes) === JSON.stringify(medidas)) {
    return { ok: true, status: 200, dados: { precisa: d.marcado, observacao, jaEstava: true } };
  }
  // A hora do toque (sem sinal, a do aparelho, conferida): vale para o "quando marcou" e para o histórico
  const { registradoEm } = horarioDoToque(relogio.em, agora.getTime(), relogio.agoraAparelho);
  // A concorrência com a conclusão: só grava na atividade que ainda não foi concluída
  const { count } = await prisma.atividadeOs.updateMany({
    where: { id: atividade.id, empresaId, status: { notIn: ["CONCLUIDA", "CANCELADA"] } },
    data: {
      ...camposDoPedidoDoTecnico({ precisaOrcamento: d.marcado, precisaOrcamentoObs: observacao }, registradoEm),
      medidasOrcamento: medidas.length ? medidas : Prisma.DbNull,
    },
  });
  if (!count) return { ok: false, status: 409, erro: MSG_ORCAMENTO_CONCLUIDA };
  await prisma.osHistorico.create({
    data: {
      ordemServicoId: atividade.ordemServico.id, usuarioId: ctx.usuarioId, acao: acaoHistoricoOrcamento(d.marcado), criadoEm: registradoEm,
      detalhes: detalheHistoricoOrcamento(atividade.titulo, { marcado: d.marcado, observacao, medidas }).slice(0, 1000),
    },
  });
  // R5: a pendência "Orçamento a fazer" nasce já na marcação (o mesmo caminho do sincronizar-status)
  if (d.marcado) await semDerrubarPendencia(() => pendenciaPedidaPeloTecnico(atividade.ordemServico.id, empresaId, agora));
  return { ok: true, status: 200, dados: { precisa: d.marcado, observacao, jaEstava: false } };
}
