/**
 * A21 — VÁRIAS FOTOS de uma vez no chat (regras puras: tela e testes). As fotos escolhidas (galeria, até 10) ou tiradas
 * na câmera em sequência formam uma FILA antes de enviar, acima do texto: cada uma com o X e um texto só, opcional.
 * O equipamento escolhido vale para o LOTE; cada foto pode ter o seu. A foto em que o aparelho leu um QR segue as
 * regras de sempre (o QR), e não o lote. Ao enviar, cada foto vira UMA mensagem, na ordem da fila; o texto e a citação
 * vão na primeira.
 */
import type { RefCitacao } from "@/lib/tecnico/comentarios";

/** O que a caixa de escrever envia; `respostaA` = a mensagem respondida (pelo id, ou pelo clientId se ainda "Enviando…") */
export interface EnvioMensagem {
  texto: string; foto?: string; miniatura?: string; respostaA?: RefCitacao;
  /** CHAT-1.1: o equipamento da foto escolhido (null = "Sem equipamento") e o QR code lido nela, no aparelho */
  equipamentoId?: string | null; qr?: string;
}

/** Fotos por envio (a fila não passa disso; o que sobra da galeria fica de fora, com o aviso) */
export const MAX_FOTOS_POR_ENVIO = 10;
export const MSG_LIMITE_FOTOS = `Até ${MAX_FOTOS_POR_ENVIO} fotos por envio`;
export const msgFotosDeFora = (n: number) => `${MSG_LIMITE_FOTOS}: ${n === 1 ? "1 foto ficou de fora" : `${n} fotos ficaram de fora`}.`;

/**
 * Uma foto na fila. `escolha`: o equipamento só desta foto (undefined = segue o lote; null = "Sem equipamento").
 * `qr`: o QR code lido nela, no aparelho.
 */
export interface FotoNaFila { id: string; foto: string; miniatura: string; qr: string | null; escolha?: string | null }

/** Quantas ainda cabem na fila */
export const vagasNaFila = (naFila: number) => Math.max(0, MAX_FOTOS_POR_ENVIO - naFila);

/**
 * O equipamento escolhido para esta foto: o dela; senão, com QR lido, nenhum (valem as regras, e o QR entra nelas);
 * senão, o do lote. undefined = ninguém escolheu (as regras decidem).
 */
export function escolhaDaFoto(f: Pick<FotoNaFila, "escolha" | "qr">, lote: string | null | undefined): string | null | undefined {
  if (f.escolha !== undefined) return f.escolha;
  if (f.qr) return undefined;
  return lote;
}

/**
 * As mensagens do envio, na ordem: sem foto, só o texto; com fotos, uma por foto, com o texto e a citação na primeira.
 */
export function enviosDoLote(a: { texto: string; fotos: readonly FotoNaFila[]; lote?: string | null; respostaA?: RefCitacao | null }): EnvioMensagem[] {
  const ref = a.respostaA ? { respostaA: a.respostaA } : {};
  if (!a.fotos.length) return a.texto ? [{ texto: a.texto, ...ref }] : [];
  return a.fotos.map((f, i) => {
    const escolha = escolhaDaFoto(f, a.lote);
    return {
      texto: i === 0 ? a.texto : "", foto: f.foto, miniatura: f.miniatura, ...(i === 0 && ref),
      ...(escolha !== undefined && { equipamentoId: escolha }), ...(f.qr && { qr: f.qr }),
    };
  });
}
