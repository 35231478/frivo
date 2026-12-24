/**
 * ATENDIMENTO WHATSAPP — as regras de MÍDIA (puro: servidor, tela e testes).
 *
 * O que a WhatsApp Cloud API aceita enviar, por tipo e tamanho, e o limite do que o Frivo baixa ao receber.
 * (https://developers.facebook.com/docs/whatsapp/cloud-api/reference/media#supported-media-types)
 */
import type { TipoMensagem } from "./aviso";

export type TipoMidiaEnvio = "imagem" | "audio" | "video" | "documento";

const MB = 1024 * 1024;

export const REGRAS_ENVIO: Record<TipoMidiaEnvio, { mimes: string[]; maxBytes: number; metaTipo: string }> = {
  imagem: { mimes: ["image/jpeg", "image/png"], maxBytes: 5 * MB, metaTipo: "image" },
  audio: { mimes: ["audio/aac", "audio/amr", "audio/mpeg", "audio/mp4", "audio/ogg"], maxBytes: 16 * MB, metaTipo: "audio" },
  video: { mimes: ["video/mp4", "video/3gpp"], maxBytes: 16 * MB, metaTipo: "video" },
  documento: {
    mimes: [
      "application/pdf", "text/plain", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ],
    // A Meta aceita até 100 MB, mas o Frivo recebe o arquivo pela própria rota (limite da hospedagem)
    maxBytes: 16 * MB,
    metaTipo: "document",
  },
};

/** O tipo puro (sem "; codecs=…"), minúsculo */
export const mimeBase = (mime: string | null | undefined) => (mime ?? "").toLowerCase().split(";")[0].trim();

/** Em que tipo de mensagem este arquivo vai (pelo mime). Nulo = o WhatsApp não aceita. */
export function tipoDeEnvio(mime: string | null | undefined): TipoMidiaEnvio | null {
  const b = mimeBase(mime);
  for (const [tipo, r] of Object.entries(REGRAS_ENVIO) as [TipoMidiaEnvio, (typeof REGRAS_ENVIO)[TipoMidiaEnvio]][]) {
    if (r.mimes.includes(b)) return tipo;
  }
  return null;
}

/** Confere o arquivo a enviar. Devolve o tipo, ou o motivo da recusa em português. */
export function conferirEnvio(mime: string | null | undefined, tamanho: number): { ok: true; tipo: TipoMidiaEnvio } | { ok: false; erro: string } {
  const tipo = tipoDeEnvio(mime);
  if (!tipo) return { ok: false, erro: "Este tipo de arquivo não pode ser enviado pelo WhatsApp (use foto JPG/PNG, áudio, vídeo MP4 ou PDF/Office)." };
  if (!(tamanho > 0)) return { ok: false, erro: "Arquivo vazio. Envie outro." };
  const max = REGRAS_ENVIO[tipo].maxBytes;
  if (tamanho > max) return { ok: false, erro: `Arquivo grande demais para o WhatsApp: o limite é ${Math.round(max / MB)} MB.` };
  return { ok: true, tipo };
}

/** Até quanto o Frivo baixa da Meta ao receber (acima disso a mensagem fica com "veja no celular") */
export const LIMITE_BAIXAR_BYTES = 25 * MB;

/** Sem o armazenamento de arquivos ligado, até quanto a mídia vai para o banco (como os anexos da OS) */
export const LIMITE_NO_BANCO_BYTES = 4 * MB;

/** O tipo da mensagem que guarda um arquivo enviado */
export const tipoMensagemDoEnvio = (t: TipoMidiaEnvio): TipoMensagem => t;

/**
 * O anexo que a tela de Atendimento manda: até 4 MB. O corpo da requisição na Vercel para em 4,5 MB, e o Frivo já
 * trabalha assim nos anexos da OS. Foto, áudio curto, PDF e planilha cabem; vídeo grande, mande pelo celular.
 */
export const LIMITE_ANEXO_TELA_BYTES = 4 * MB;
