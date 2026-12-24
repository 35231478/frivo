/**
 * O TAMANHO DOS ANEXOS DA OS, como no Field: imagem e vídeo até 50 MB, documento até 10 MB. Regras puras, usadas na tela e
 * no servidor. O arquivo pequeno vai num pedido só; o grande sobe em partes de até 3 MB (a hospedagem recusa corpo acima de
 * 4,5 MB) e, com internet ruim, continua da parte em que parou.
 */
import { identificarTipo, MSG_TIPO_NAO_PERMITIDO, MSG_VIDEO, motivoEspecifico, TIPOS_DOCUMENTO } from "@/lib/anexos";
import type { Preparado } from "@/lib/anexos-enviar";
import { ENVIO_VALIDO, ehVideo, pareceVideo, tipoDeVideo } from "@/lib/portal/video";

const MB = 1024 * 1024;
export const MAX_IMAGEM_VIDEO = 50 * MB;
export const MAX_DOCUMENTO = 10 * MB;
/** Até aqui, um pedido só */
export const ENVIO_DIRETO_MAX = 4 * MB;
export const PARTE_BYTES = 3 * MB;
export const PARTES_MAX = Math.ceil(MAX_IMAGEM_VIDEO / PARTE_BYTES);
export { ENVIO_VALIDO };

export const MSG_VIDEO_OS_GRANDE = "O vídeo passa de 50 MB. Envie um mais curto.";
export const MSG_IMAGEM_GRANDE = "A imagem passa de 50 MB. Envie uma menor.";
export const MSG_DOCUMENTO_GRANDE = "O documento passa de 10 MB. Envie um menor.";
export const MSG_VIDEO_OS_TIPO = "Formato de vídeo não aceito. Envie MP4, MOV, 3GP ou WEBM.";
export const MSG_SEM_ARMAZENAMENTO = "Arquivo acima de 4 MB não pode ser enviado agora. Envie um menor.";
/** Vídeo escolhido na janela da foto */
export const MSG_VIDEO_NAO_E_FOTO = "vídeo entra em “Adicionar vídeo”.";
export const MSG_ANEXO_VAZIO = "Arquivo vazio. Envie outro.";
/** A linha da aba Anexos */
export const TEXTO_LIMITES = "Imagens e vídeos até 50 MB e documentos até 10 MB (PDF, DOC ou XLS).";

/** O tipo pelos BYTES (nunca pelo nome), só vídeo ou documento: a foto entra pela janela dela, com equipamento e legenda */
export function tipoDoAnexoGrande(bytes: Uint8Array, nome: string): string | null {
  const video = tipoDeVideo(bytes);
  if (video) return video;
  const tipo = identificarTipo(bytes, nome);
  return tipo && (TIPOS_DOCUMENTO as readonly string[]).includes(tipo) ? tipo : null;
}

/** O tamanho passou do limite do tipo? A mensagem, ou null */
export function passouDoLimite(tipo: string, tamanho: number): string | null {
  if (ehVideo(tipo)) return tamanho > MAX_IMAGEM_VIDEO ? MSG_VIDEO_OS_GRANDE : null;
  return tamanho > MAX_DOCUMENTO ? MSG_DOCUMENTO_GRANDE : null;
}

/** O que impede o envio, antes de gastar a internet. null = pode enviar */
export async function problemaDoAnexo(f: File): Promise<string | null> {
  if (!f.size) return MSG_ANEXO_VAZIO;
  const inicio = new Uint8Array(await f.slice(0, 32).arrayBuffer());
  const tipo = tipoDoAnexoGrande(inicio, f.name);
  if (tipo) return passouDoLimite(tipo, f.size);
  const motivo = motivoEspecifico(inicio);
  return pareceVideo(f) || motivo === MSG_VIDEO ? MSG_VIDEO_OS_TIPO : motivo ?? MSG_TIPO_NAO_PERMITIDO;
}
/** O mesmo, no formato do envio de anexos (components/anexos/envio) */
export async function conferirAnexoDaOs(f: File): Promise<Preparado> {
  const erro = await problemaDoAnexo(f).catch(() => "Não foi possível ler o arquivo. Escolha de novo.");
  return erro ? { ok: false, erro } : { ok: true, arquivo: f };
}
