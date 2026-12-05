/**
 * T2 (5 e 20): LIMITE DAS FOTOS GERAIS DA OS no app do técnico — regras PURAS (aparelho, servidor e testes).
 *
 * Foto geral = foto do serviço tirada pelo app sem equipamento ("Geral da OS"). As fotos do equipamento (antes,
 * depois, checklist) e as que o escritório envia não contam. O limite é por OS (somando as atividades dela) e por
 * empresa (`configuracoes.app_fotos_gerais_limite`, padrão 60). O servidor recusa acima do limite; o app conta o que
 * o aparelho já tem mais a fila, e a câmera para de aceitar ao chegar nele.
 */
import { z } from "zod";

export const FOTOS_GERAIS_PADRAO = 60;
export const FOTOS_GERAIS_MIN = 1;
/** O teto de anexos da OS (MAX_ANEXOS_OS) */
export const FOTOS_GERAIS_MAX = 300;

/** O limite configurado, sempre dentro da faixa (valor estranho no banco = padrão) */
export function limiteFotosGerais(v: unknown): number {
  const n = typeof v === "number" && Number.isInteger(v) ? v : NaN;
  return n >= FOTOS_GERAIS_MIN && n <= FOTOS_GERAIS_MAX ? n : FOTOS_GERAIS_PADRAO;
}
export const limiteFotosGeraisSchema = z.number().int("Use um número inteiro de fotos.")
  .min(FOTOS_GERAIS_MIN, `No mínimo ${FOTOS_GERAIS_MIN} foto.`).max(FOTOS_GERAIS_MAX, `No máximo ${FOTOS_GERAIS_MAX} fotos.`);
export const limiteFotosGeraisValido = (n: number) => limiteFotosGeraisSchema.safeParse(n).success;

/** A mensagem do limite (app e servidor) */
export const msgLimiteFotosGerais = (limite: number) => (limite === 1 ? "Limite de 1 foto geral desta OS" : `Limite de ${limite} fotos gerais desta OS`);

/** Quantas fotos gerais a OS já tem no aparelho: as desta atividade (retrato + fila) e as das outras atividades */
export function fotosGeraisNaOs(fotosDaAtividade: readonly { equipamentoId: string | null }[], outrasAtividades = 0): number {
  return fotosDaAtividade.filter((f) => !f.equipamentoId).length + Math.max(0, outrasAtividades);
}

/** Quantas fotos gerais ainda cabem */
export const vagasFotosGerais = (limite: number, usadas: number) => Math.max(0, limite - usadas);
