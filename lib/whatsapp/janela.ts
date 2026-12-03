/**
 * ATENDIMENTO WHATSAPP — a JANELA DE 24 HORAS da Meta (puro: servidor, tela e testes).
 *
 * A empresa só pode mandar mensagem livre (texto, foto, áudio, vídeo, documento) até 24 h depois da ÚLTIMA mensagem do
 * cliente. Fora dela, só um modelo (template) aprovado pela Meta. A janela é sempre contada da última ENTRADA — a
 * mensagem da empresa não a renova.
 */
export const JANELA_MS = 24 * 60 * 60 * 1000;

/** A partir de quanto tempo restante a tela avisa que a janela está acabando */
export const AVISO_JANELA_MS = 2 * 60 * 60 * 1000;

export interface Janela {
  aberta: boolean;
  /** Quando fecha (nulo: o cliente nunca escreveu) */
  fechaEm: Date | null;
  /** Milissegundos que faltam (0 quando fechada) */
  restanteMs: number;
}

export function janela(ultimaEntradaEm: Date | string | null | undefined, agora: Date = new Date()): Janela {
  if (!ultimaEntradaEm) return { aberta: false, fechaEm: null, restanteMs: 0 };
  const inicio = new Date(ultimaEntradaEm);
  if (Number.isNaN(inicio.getTime())) return { aberta: false, fechaEm: null, restanteMs: 0 };
  const fechaEm = new Date(inicio.getTime() + JANELA_MS);
  const restanteMs = Math.max(0, fechaEm.getTime() - agora.getTime());
  return { aberta: restanteMs > 0, fechaEm, restanteMs };
}

/** "Faltam 3 h 20 min para fechar a janela" / "Janela fechada: só modelo aprovado" */
export function textoJanela(j: Janela): string {
  if (!j.fechaEm) return "O cliente ainda não escreveu: só um modelo aprovado pode iniciar a conversa.";
  if (!j.aberta) return "A janela de 24 h fechou: só um modelo aprovado pode ser enviado.";
  const min = Math.ceil(j.restanteMs / 60_000);
  const h = Math.floor(min / 60);
  const m = min % 60;
  const quanto = h > 0 ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
  return `Faltam ${quanto} para fechar a janela de 24 h.`;
}

export const MSG_JANELA_FECHADA = "A janela de 24 h está fechada: fora dela, só um modelo aprovado pode ser enviado.";
