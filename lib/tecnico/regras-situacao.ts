/**
 * Item 9 da 2ª rodada (A22 + A33) — como a EMPRESA usa a Situação do equipamento no app (configuração, não regra fixa).
 * Gravado em Configuracao.app_situacao_equipamento (JSON); nulo = o padrão de fábrica. Puro e leve: lido pelo ConfigApp
 * (servidor e app) e pelas regras da tela (lib/tecnico/situacao-equipamento).
 *
 *  - `situacao`:
 *    - OBRIGATORIA (padrão de fábrica): o equipamento atendido só fica pronto com a situação escolhida (conta no
 *      "Faltam N" do app);
 *    - OPCIONAL: como era antes, escolhe se quiser;
 *    - DESLIGADA: a seção some do app (o relatório segue calculando pelo checklist, como sem situação informada).
 *    Em Atenção ou Parado, "O que está acontecendo" (texto ou áudio) é sempre pedido, com a seção ligada.
 *  - `fotoProblema`: OPCIONAL (padrão: um lembrete único, "Sem foto do problema. Tirar agora?") ou OBRIGATORIA (conta
 *    no "Faltam N").
 * Vale para o que o técnico grava daqui em diante no app: o servidor não trava a conclusão por isso, e nada já gravado
 * é reescrito (a atividade encerrada só mostra).
 */
import { z } from "zod";

export const MODOS_SITUACAO = ["OBRIGATORIA", "OPCIONAL", "DESLIGADA"] as const;
export type ModoSituacao = (typeof MODOS_SITUACAO)[number];
export const MODOS_FOTO_PROBLEMA = ["OPCIONAL", "OBRIGATORIA"] as const;
export type ModoFotoProblema = (typeof MODOS_FOTO_PROBLEMA)[number];
export interface RegrasSituacao { situacao: ModoSituacao; fotoProblema: ModoFotoProblema }

/** O padrão de fábrica (empresa nova e empresa que nunca mexeu) */
export const REGRAS_SITUACAO_PADRAO: RegrasSituacao = { situacao: "OBRIGATORIA", fotoProblema: "OPCIONAL" };
/**
 * Retrato guardado no aparelho antes desta versão (sem as regras): a tela mostra a situação como opcional e nada dela
 * entra no "Faltam N" (lib/tecnico/offline/estado › recalcular), exatamente como antes, até o próximo retrato.
 */
export const REGRAS_SITUACAO_RETRATO_ANTIGO: RegrasSituacao = { situacao: "OPCIONAL", fotoProblema: "OPCIONAL" };

/** O que a API de configurações aceita (campo ausente = o padrão de fábrica) */
export const regrasSituacaoSchema = z.object({
  situacao: z.enum(MODOS_SITUACAO, { errorMap: () => ({ message: "Situação: Obrigatória, Opcional ou Desligada." }) }).optional(),
  fotoProblema: z.enum(MODOS_FOTO_PROBLEMA, { errorMap: () => ({ message: "Foto do problema: Opcional ou Obrigatória." }) }).optional(),
}).strict();

/** Lê o JSON gravado (tolerante: valor estranho = o padrão de fábrica daquele campo) */
export function lerRegrasSituacao(json: unknown): RegrasSituacao {
  const o = json && typeof json === "object" && !Array.isArray(json) ? (json as Record<string, unknown>) : {};
  const situacao = MODOS_SITUACAO.includes(o.situacao as ModoSituacao) ? (o.situacao as ModoSituacao) : REGRAS_SITUACAO_PADRAO.situacao;
  const fotoProblema = MODOS_FOTO_PROBLEMA.includes(o.fotoProblema as ModoFotoProblema) ? (o.fotoProblema as ModoFotoProblema) : REGRAS_SITUACAO_PADRAO.fotoProblema;
  return { situacao, fotoProblema };
}

export const regrasSituacaoNoPadrao = (r: RegrasSituacao) =>
  r.situacao === REGRAS_SITUACAO_PADRAO.situacao && r.fotoProblema === REGRAS_SITUACAO_PADRAO.fotoProblema;
