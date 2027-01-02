/**
 * Item 16 (2ª rodada do app) — FOTOS MÍNIMAS no SERVIDOR: o "concluir" que chega pela fila do app é conferido de novo
 * com a regra do aparelho (lib/tecnico/fotos-minimas), lida do banco (o tipo de OS da atividade e as fotos gravadas,
 * na ordem da fila: as fotos tiradas antes do toque em Concluir já subiram). Nunca confia no aparelho:
 *  - sala atendida abaixo do mínimo e SEM a permissão OS › Concluir sem as fotos mínimas: a conclusão é recusada, com
 *    a lista das salas (o técnico tira as fotos e conclui de novo);
 *  - COM a permissão: conclui, e o histórico da OS registra quem pulou (o usuário da linha) e as salas, com o que faltou
 *    em cada uma. O resultado da operação (sync_operacoes) leva a mesma lista.
 * Só o app passa por aqui: a conclusão pelo escritório segue como era. A atividade já concluída não é reavaliada.
 */
import { prisma } from "@/lib/prisma";
import { carregarExecucao } from "@/lib/execucao/dados";
import { horaDaGravacao, type ContextoExecucao } from "@/lib/execucao/contexto";
import {
  ACAO_HISTORICO_FOTOS, detalheHistoricoFotos, msgSemPermissaoFotos, regraDeFotos, salasSemFotos, semReavaliar, textoFaltaFotos,
  type FaltaFotos, type FotosMinimas,
} from "@/lib/tecnico/fotos-minimas";
import { fotosDoQueViu } from "@/lib/tecnico/exigencias-vistas";

export interface FotosNaConclusao { regra: FotosMinimas; salas: { equipamentoId: string; sala: string; falta: FaltaFotos }[] }

/**
 * As salas atendidas abaixo do mínimo, como estão gravadas agora; null = sem regra (ou nada faltando). `vistas` (D-81): o
 * mínimo que o aparelho cobrou; o que o escritório aumentou depois não conta, e vem em `novas` para o histórico.
 */
export async function fotosFaltandoNaConclusao(ctx: ContextoExecucao, vistas?: FotosMinimas | null): Promise<{ fotos: FotosNaConclusao | null; novas: string[] }> {
  if (semReavaliar(ctx.atividade.status)) return { fotos: null, novas: [] };
  const exec = await carregarExecucao(ctx.empresaId, ctx.atividade.ordemServico.id, ctx.atividade.id);
  const hoje = regraDeFotos(exec?.atividade.tipoOs);
  if (!exec || !hoje) return { fotos: null, novas: [] };
  const faltam = (r: FotosMinimas | null) => salasSemFotos(exec.equipamentos, r).map(({ equipamentoId, sala, falta }) => ({ equipamentoId, sala, falta }));
  const regra = vistas === undefined ? hoje : fotosDoQueViu(hoje, vistas);
  const salas = faltam(regra);
  const novas = regra === hoje ? [] : faltam(hoje).filter((x) => !salas.some((s) => s.equipamentoId === x.equipamentoId)).map((x) => x.sala);
  return { fotos: regra && salas.length ? { regra, salas } : null, novas };
}

/** Sem a permissão: a recusa (a fila não conclui); com ela, null */
export function recusaSemPermissao(f: FotosNaConclusao | null, podePular: boolean) {
  return f && !podePular ? { ok: false as const, status: 422, erro: msgSemPermissaoFotos(f.salas), extra: { fotosMinimas: resumo(f) } } : null;
}

/** Concluída sem as fotos: o histórico da OS (quem pulou = o usuário da linha) */
export async function registrarConclusaoSemFotos(ctx: ContextoExecucao, f: FotosNaConclusao, em?: Date) {
  await prisma.osHistorico.create({
    data: {
      ordemServicoId: ctx.atividade.ordemServico.id, usuarioId: ctx.usuarioId, acao: ACAO_HISTORICO_FOTOS,
      detalhes: detalheHistoricoFotos(ctx.atividade.titulo, f.regra, f.salas), criadoEm: em ?? horaDaGravacao(ctx),
    },
  });
}

/** O que vai no resultado da operação (e na recusa): a regra e as salas, com o que faltou em cada uma */
export const resumo = (f: FotosNaConclusao) => ({
  regra: f.regra, salas: f.salas.map((s) => ({ equipamentoId: s.equipamentoId, sala: s.sala, falta: textoFaltaFotos(s.falta) })),
});
