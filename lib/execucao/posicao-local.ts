/**
 * CHEGADA PELO GPS (segunda rodada do app, item 5) — o lado do SERVIDOR da posição do local.
 *
 * A primeira chegada confirmada ("Cheguei", op avisoCliente) a uma unidade SEM posição no cadastro grava a posição do
 * aparelho na unidade. Quem pode: quem pode registrar o "Cheguei" daquela atividade (o técnico dela — a fila confere o
 * escopo e a empresa em carregarContexto); nada mais é preciso, porque só se preenche o que está VAZIO. Corrigir uma
 * posição que já existe continua sendo do escritório (Clientes › Endereços).
 *
 * Regras (todas aqui, nunca no aparelho):
 *  - "Rastrear localização dos técnicos" desligado (ou o módulo Mapa da equipe): nada é gravado, mesmo que chegue;
 *  - precisão do GPS pior que PRECISAO_MAX_GRAVAR_M: nada é gravado (rede/Wi-Fi não vira endereço do cliente);
 *  - a unidade da OS, da mesma empresa, e AINDA sem posição: a condição vai no próprio UPDATE — a fila que subiu tarde,
 *    dois aparelhos juntos ou o escritório que pôs a posição no meio tempo nunca são sobrescritos;
 *  - fica registrado na unidade (origem, quando, quem, precisão) e no histórico da OS.
 */
import { prisma } from "@/lib/prisma";
import { carregarConfigApp } from "@/lib/tecnico/config-app-server";
import { temModulo } from "@/lib/modulos/servidor";
import { ACAO_POSICAO_LOCAL, ORIGEM_CHEGADA_APP, detalhePosicaoLocal, leituraServeParaLocal, type PosicaoLocal } from "@/lib/tecnico/chegada-gps";
import type { ContextoExecucao } from "@/lib/execucao/contexto";
import { DO_APP } from "@/lib/colaborador/app";

export type ResultadoPosicaoLocal = "gravada" | "ja-tinha" | "desligado" | "imprecisa" | "sem-unidade";

export async function gravarPosicaoDoLocal(ctx: ContextoExecucao, p: PosicaoLocal, registradoEm: Date): Promise<ResultadoPosicaoLocal> {
  const { empresaId } = ctx;
  const unidadeId = ctx.atividade.ordemServico.unidadeId;
  if (!unidadeId) return "sem-unidade";
  const config = await carregarConfigApp(empresaId);
  if (!config.rastrearLocalizacao || !(await temModulo(empresaId, "mapa"))) return "desligado";
  if (!leituraServeParaLocal(p)) return "imprecisa";
  const { count } = await prisma.unidade.updateMany({
    // "sem posição" = a mesma regra do app (lib/tecnico/chegada-gps › temPosicao): nula, ou 0,0
    where: { id: unidadeId, empresaId, OR: [{ latitude: null }, { longitude: null }, { latitude: 0, longitude: 0 }] },
    data: {
      latitude: p.lat, longitude: p.lng,
      posicaoOrigem: ORIGEM_CHEGADA_APP, posicaoRegistradaEm: registradoEm, posicaoRegistradaPorId: ctx.usuarioId, posicaoPrecisaoM: p.precisao,
    },
  });
  if (!count) return "ja-tinha";
  const unidade = await prisma.unidade.findFirst({ where: { id: unidadeId, empresaId }, select: { nome: true } });
  await prisma.osHistorico.create({
    data: {
      ordemServicoId: ctx.atividade.ordemServico.id, usuarioId: ctx.usuarioId, acao: ACAO_POSICAO_LOCAL, criadoEm: registradoEm,
      detalhes: `${detalhePosicaoLocal(unidade?.nome ?? "Local", p)} ${DO_APP}`.slice(0, 1000),
    },
  });
  return "gravada";
}
