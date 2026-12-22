/**
 * O logo do portal do cliente (Configurações › Portal). Ele vai em toda página do portal, então tem limite de tamanho, e
 * o tipo é decidido pelos bytes (caçada de configurações C-8). HEIC fica de fora porque o navegador não mostra.
 */
export const PORTAL_LOGO_MAX = 1024 * 1024; // 1 MB
export const PORTAL_LOGO_TIPOS = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
export const MSG_PORTAL_LOGO_TIPO = "Envie apenas imagens (JPG, PNG ou WEBP).";
export const MSG_PORTAL_LOGO_TAMANHO = "Logo muito grande. Tamanho máximo: 1 MB.";

/** Conferência na tela, antes de ler o arquivo: o servidor confere de novo pelos bytes. */
export function erroDoArquivoDeLogo(arquivo: { type: string; size: number }): string | null {
  if (!(PORTAL_LOGO_TIPOS as readonly string[]).includes(arquivo.type)) return MSG_PORTAL_LOGO_TIPO;
  if (arquivo.size > PORTAL_LOGO_MAX) return MSG_PORTAL_LOGO_TAMANHO;
  return null;
}
