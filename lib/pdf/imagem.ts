/**
 * Foto dentro do PDF — a selfie da assinatura, hoje no contrato da admissão e nos documentos
 * gerados por modelo. Fica aqui, na maquinaria compartilhada, porque os dois precisam do mesmo
 * cuidado: o tipo sai dos BYTES, e qualquer coisa que não abra fica de fora sem derrubar o papel.
 */

import type { PDFDocument, PDFImage } from "pdf-lib";
import { identificarTipo } from "@/lib/anexos";
import { decodificarDataUrl } from "@/lib/anexos-server";

/** A imagem embutida, ou null quando não é foto (ou não abre). Nunca lança. */
export async function embutirFoto(doc: PDFDocument, dataUrl: string | null | undefined): Promise<PDFImage | null> {
  if (!dataUrl) return null;
  const bytes = decodificarDataUrl(dataUrl);
  if (!bytes) return null;
  const tipo = identificarTipo(bytes, "foto");
  try {
    if (tipo === "image/png") return await doc.embedPng(bytes);
    if (tipo === "image/jpeg") return await doc.embedJpg(bytes);
  } catch { return null; }
  return null;
}

/** Até este peso a logo entra como veio; acima, é reduzida */
const TAMANHO_LOGO_DIRETO = 200_000;
/** Lado maior da logo no PDF, em pixels: o dobro do que o timbre ocupa a 300 dpi */
const LADO_MAX_LOGO = 900;
/**
 * A logo da empresa. O cadastro aceita até 2 MB e WEBP: a grande é reduzida e a WEBP vira PNG, em vez de sumir do
 * documento sem ninguém saber. Ilegível: o documento sai com o nome da empresa.
 */
export async function embutirLogo(doc: PDFDocument, logo: string | null): Promise<PDFImage | null> {
  const m = logo ? /^data:[^;,]*(?:;[^;,]*)*;base64,([\s\S]+)$/.exec(logo) : null;
  if (!m) return null;
  try {
    const bytes = new Uint8Array(Buffer.from(m[1], "base64"));
    const tipo = identificarTipo(bytes);
    if (tipo !== "image/png" && tipo !== "image/jpeg" && tipo !== "image/webp") return null;
    if (tipo === "image/webp" || bytes.length > TAMANHO_LOGO_DIRETO) {
      const sharp = (await import("sharp")).default;
      const menor = sharp(bytes, { failOn: "none" }).rotate().resize({ width: LADO_MAX_LOGO, height: LADO_MAX_LOGO, fit: "inside", withoutEnlargement: true });
      // JPG continua JPG (foto em PNG pesa muito mais); PNG e WEBP ficam em PNG, por causa da transparência
      return tipo === "image/jpeg" ? await doc.embedJpg(await menor.jpeg({ quality: 88 }).toBuffer()) : await doc.embedPng(await menor.png().toBuffer());
    }
    if (tipo === "image/png") return await doc.embedPng(bytes);
    if (tipo === "image/jpeg") return await doc.embedJpg(bytes);
  } catch { /* logo ilegível: o documento sai com o nome da empresa */ }
  return null;
}
