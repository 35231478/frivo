/**
 * Conclusão SEM EQUIPAMENTO justificada — as regras puras do motivo (tela da OS, app do técnico e servidor; sem banco).
 * Um só motivo, com o mesmo mínimo, pela rota da OS (com sinal) e pela fila do app (N13: também sem sinal).
 */
import { z } from "zod";

export const MOTIVO_MINIMO = 10;
export const MOTIVO_MAXIMO = 500;
export const MSG_MOTIVO_CURTO = `Explique o motivo (pelo menos ${MOTIVO_MINIMO} caracteres).`;

export const motivoSemEquipamentoSchema = z.string().trim()
  .min(MOTIVO_MINIMO, MSG_MOTIVO_CURTO)
  .max(MOTIVO_MAXIMO, `Motivo com no máximo ${MOTIVO_MAXIMO} caracteres.`);

/** O motivo digitado já serve? (o app confere antes de pôr na fila; o servidor confere de novo) */
export const motivoValido = (motivo: string) => motivoSemEquipamentoSchema.safeParse(motivo).success;
