/**
 * A situação e o que precisa do equipamento, vindas da fila do app do técnico (lib/tecnico/situacao-equipamento).
 * Chega aqui pelo contexto de execução (lib/tecnico/sync › executar): a atividade da empresa de quem envia, no escopo
 * dele, com o equipamento vinculado — as mesmas travas da observação do equipamento (atividade concluída: recusa
 * dizendo quem concluiu; cancelada: recusa). Grava nas colunas do R4 (atividade_equipamentos.situacao/necessidade).
 *
 * Quem prevalece (`decidirSituacao`): o campo só grava se o valor no servidor ainda é o que o técnico via; se o
 * escritório corrigiu depois, fica o do escritório e o app avisa (`aviso`). A gravação é condicional (o valor lido está
 * no `where`): uma correção do escritório entre a leitura e a escrita também prevalece.
 */
import { prisma } from "@/lib/prisma";
import type { ContextoExecucao } from "@/lib/execucao/contexto";
import type { ResultadoAcao } from "@/lib/execucao/acoes";
import { validarAudio } from "@/lib/execucao/audio";
import { MSG_ESCRITORIO_CORRIGIU, decidirSituacao, valorSituacao, type DadosSituacao, type ValorSituacao } from "@/lib/tecnico/situacao-equipamento";

export async function gravarSituacaoEquipamento(ctx: ContextoExecucao, d: DadosSituacao): Promise<ResultadoAcao<ValorSituacao & { aviso?: string }>> {
  const id = ctx.vinculo!.id;
  const lido = await prisma.atividadeEquipamento.findUnique({ where: { id }, select: { situacao: true, necessidade: true } });
  if (!lido) return { ok: false, status: 404, erro: "Este equipamento não está vinculado a esta atividade." };
  const { grava, mantidos } = decidirSituacao(lido, d);
  let corrigido = mantidos.length > 0;
  if (Object.keys(grava).length) {
    const { count } = await prisma.atividadeEquipamento.updateMany({ where: { id, situacao: lido.situacao, necessidade: lido.necessidade }, data: grava });
    if (!count) corrigido = true;
  }
  const agora = await prisma.atividadeEquipamento.findUnique({ where: { id }, select: { situacao: true, necessidade: true } });
  return { ok: true, status: 200, dados: { ...valorSituacao(agora ?? lido), ...(corrigido && { aviso: MSG_ESCRITORIO_CORRIGIU }) } };
}

/**
 * Item 9 (A33): o áudio do "O que está acontecendo" (Atenção/Parado), gravado quando o técnico não pode digitar nem
 * ditar (sem sinal). O tipo é conferido pelos bytes (lib/execucao/audio, o mesmo do checklist); null tira. Vai na
 * coluna nova atividade_equipamentos.situacao_audio_url, do vínculo do contexto (empresa e escopo já conferidos). Não
 * marca o equipamento como atendido (a situação também não marca).
 */
export async function gravarAudioSituacao(ctx: ContextoExecucao, dataUrl: string | null): Promise<ResultadoAcao<{ audio: boolean }>> {
  let situacaoAudioUrl: string | null = null;
  if (dataUrl !== null) {
    const v = validarAudio(dataUrl);
    if (!v.ok) return { ok: false, status: 400, erro: v.erro };
    situacaoAudioUrl = v.dataUrl;
  }
  await prisma.atividadeEquipamento.update({ where: { id: ctx.vinculo!.id }, data: { situacaoAudioUrl }, select: { id: true } });
  return { ok: true, status: 200, dados: { audio: !!situacaoAudioUrl } };
}
