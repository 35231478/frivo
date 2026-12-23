/**
 * VÍDEO DO CHAMADO (portal do cliente) — as regras puras, usadas na tela e no servidor. O vídeo sobe em partes de até
 * 3 MB (a hospedagem recusa corpo acima de 4,5 MB) e, com internet ruim, continua da parte em que parou.
 */
export const VIDEO_MAX_BYTES = 40 * 1024 * 1024;
export const VIDEO_PARTE_BYTES = 3 * 1024 * 1024;
export const VIDEO_MAX_PARTES = Math.ceil(VIDEO_MAX_BYTES / VIDEO_PARTE_BYTES);

export const MSG_VIDEO_GRANDE = "O vídeo passa de 40 MB. Envie um mais curto.";
export const MSG_VIDEO_TIPO = "Formato de vídeo não aceito. Envie MP4, MOV, 3GP ou WEBM.";
export const MSG_VIDEO_INCOMPLETO = "O vídeo chegou incompleto. Envie de novo.";
export const MSG_VIDEO_DESLIGADO = "Vídeo não é aceito aqui. Envie fotos do problema.";

/** O id do envio, criado no aparelho: reenviar o mesmo vídeo não duplica */
export const ENVIO_VALIDO = /^[A-Za-z0-9-]{16,64}$/;
/** A marca do anexo que é vídeo do cliente (os_anexos.client_id, único) */
export const MARCA_VIDEO = "portal-video:";

export const pareceVideo = (f: { type: string; name: string }) => f.type.startsWith("video/") || /\.(mp4|m4v|mov|3gp|webm)$/i.test(f.name);
export const ehVideo = (tipo: string | null | undefined) => !!tipo && tipo.startsWith("video/");

/** O tipo do vídeo pelos BYTES (nunca pelo nome). null: não é um vídeo aceito */
export function tipoDeVideo(b: Uint8Array): string | null {
  if (b.length < 12) return null;
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "video/webm";
  if (String.fromCharCode(b[4], b[5], b[6], b[7]) !== "ftyp") return null;
  const marca = String.fromCharCode(b[8], b[9], b[10], b[11]);
  if (marca === "qt  ") return "video/quicktime";
  if (/^3g/i.test(marca)) return "video/3gpp";
  // Só as marcas de vídeo: a foto do iPhone (heic) e o áudio (M4A) usam a mesma caixa
  return /^(isom|iso[2-9]|mp4[12]|avc1|M4V |MSNV|dash|mmp4)$/.test(marca) ? "video/mp4" : null;
}

export const enderecoDoVideo = (osId: string, anexoId: string) =>
  `/api/portal/chamados/${encodeURIComponent(osId)}/video?anexo=${encodeURIComponent(anexoId)}`;
