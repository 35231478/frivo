/**
 * SEG-24 (varredura de segurança 18/12): a assinatura que chega pelos links públicos (orçamento, medição, relatório da
 * OS, termo de entrega e medição de obra) é o PNG do quadro em data URL. Antes só o começo "data:image/" era
 * conferido, sem teto: passava SVG, HTML com cabeçalho de imagem ou um texto qualquer, de qualquer tamanho. Aqui o
 * tipo é conferido pelos bytes (a assinatura do PNG no começo do arquivo) e o tamanho tem o mesmo teto do aceite.
 * Puro (sem Buffer): roda no servidor e no navegador.
 */

/** O mesmo teto do aceite e da assinatura do colaborador: o desenho do quadro fica bem abaixo disso */
export const ASSINATURA_PNG_MAX_BYTES = 300 * 1024;
export const MSG_ASSINATURA_GRANDE_PUBLICA = "Assinatura grande demais: limpe o quadro e assine de novo.";

const PREFIXO = "data:image/png;base64,";
const DATA_URL_PNG = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;
/** Os 8 bytes que abrem todo arquivo PNG */
const ASSINATURA_DO_ARQUIVO = "\x89PNG\r\n\x1a\n";

/** Bytes do arquivo de um data URL base64 (sem decodificar) */
const bytesDoDataUrl = (v: string) => Math.floor(((v.length - v.indexOf(",") - 1) * 3) / 4);

/** É um data URL de PNG de verdade: base64 bem formado e os primeiros bytes são os de um PNG */
export function ehAssinaturaPng(v: unknown): v is string {
  if (typeof v !== "string" || !v.startsWith(PREFIXO)) return false;
  // o teste do tamanho vem antes da expressão: um texto enorme não é varrido à toa
  if (v.length > PREFIXO.length + Math.ceil((ASSINATURA_PNG_MAX_BYTES * 4) / 3) + 4 + 1024 * 1024) return false;
  if (!DATA_URL_PNG.test(v)) return false;
  let cabecalho: string;
  try { cabecalho = atob(v.slice(PREFIXO.length, PREFIXO.length + 12)); } catch { return false; }
  return cabecalho.startsWith(ASSINATURA_DO_ARQUIVO);
}

/** Cabe no teto de 300 KB */
export const assinaturaPngNoTeto = (v: string) => bytesDoDataUrl(v) <= ASSINATURA_PNG_MAX_BYTES;

/** As duas conferências juntas (para os esquemas que trocam a assinatura inválida por "sem assinatura") */
export const assinaturaPngAceita = (v: unknown): v is string => ehAssinaturaPng(v) && assinaturaPngNoTeto(v);
