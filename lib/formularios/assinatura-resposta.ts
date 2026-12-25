/**
 * A resposta da pergunta ASSINATURA: o desenho do quadro (PNG, em `arquivoUrl`) e, se informado, o nome de quem assinou
 * (em `resposta`). As respostas de antes do quadro guardam só o nome, nos dois campos: seguem valendo e aparecem como
 * texto. Puro: tela, app, servidor e relatório leem daqui.
 */
import { assinaturaPngNoTeto, ehAssinaturaPng, MSG_ASSINATURA_GRANDE_PUBLICA } from "@/lib/assinatura-png";

/** O nome de quem assina na pergunta (opcional) */
export const NOME_ASSINATURA_MAX = 120;
export const MSG_QUADRO_VAZIO = "Falta assinar no quadro.";
export const MSG_ASSINATURA_INVALIDA = "Assinatura inválida. Assine de novo no quadro.";

type Resposta = { resposta: string | null; arquivoUrl: string | null };

/** O valor guardado é um arquivo ou um endereço (o desenho), e não o nome digitado */
const ehEndereco = (v: string) => /^\s*(?:data:|https?:|\/)/i.test(v);

/** O desenho da assinatura; null quando não há ou quando a resposta antiga é só o nome */
export const desenhoDaAssinatura = (r: Resposta | null | undefined): string | null =>
  r?.arquivoUrl && ehEndereco(r.arquivoUrl) ? r.arquivoUrl : null;

/** O nome de quem assinou (na resposta antiga, o próprio texto digitado) */
export const nomeDaAssinatura = (r: Resposta | null | undefined): string | null =>
  (r?.resposta ?? "").trim() || (r?.arquivoUrl && !ehEndereco(r.arquivoUrl) ? r.arquivoUrl.trim() : "") || null;

/** O desenho mandado ao servidor: só PNG de verdade, até 300 KB. null = pode gravar */
export function erroDaAssinatura(desenho: string): string | null {
  if (!ehAssinaturaPng(desenho)) return MSG_ASSINATURA_INVALIDA;
  return assinaturaPngNoTeto(desenho) ? null : MSG_ASSINATURA_GRANDE_PUBLICA;
}
