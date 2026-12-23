/** Os limites de vídeo do portal (Configurações › Portal do cliente): por chamado e por dia, para cada cliente. */
import { z } from "zod";

export const VIDEOS_POR_CHAMADO_PADRAO = 5;
export const VIDEOS_POR_DIA_PADRAO = 10;
export const VIDEOS_LIMITE_MAXIMO = 100;
/** O envio parado no meio ocupa a vaga do chamado só por este tempo */
export const ENVIO_ABERTO_MS = 60 * 60_000;
/** Depois disto, o envio não continua: começa de novo */
export const ENVIO_VALE_MS = 24 * 60 * 60_000;

const MSG = `O limite de vídeos vai de 1 a ${VIDEOS_LIMITE_MAXIMO}`;
export const limiteDeVideosSchema = z.number({ invalid_type_error: MSG }).int(MSG).min(1, MSG).max(VIDEOS_LIMITE_MAXIMO, MSG);

const videos = (n: number) => `${n} ${n === 1 ? "vídeo" : "vídeos"}`;
export const msgLimiteDoChamado = (n: number) => `Limite de ${videos(n)} por chamado atingido. Envie fotos do problema.`;
export const msgLimiteDoDia = (n: number) => `Limite de ${videos(n)} por dia atingido. Tente de novo amanhã ou envie fotos.`;
