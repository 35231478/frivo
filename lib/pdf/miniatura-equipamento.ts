/**
 * R4 (pedido do Edione): a MINIATURA do cabeçalho de cada equipamento no PDF, a mesma da página
 * (components/relatorio/miniatura-equipamento): a foto do cadastro, quadrada (recorte do centro) e com cantos
 * arredondados; sem foto, o ícone do tipo em traço na cor da marca (lib/pdf/icone-equipamento), num quadro de cantos
 * arredondados.
 */
import sharp from "sharp";
import type { PDFDocument, PDFImage } from "pdf-lib";
import { C, type Desenho } from "@/lib/pdf/desenho";
import { iconeNoDesenho } from "@/lib/pdf/icone-equipamento";
import type { IconeEquipamento } from "@/lib/equipamento/icones";

/** O lado da miniatura no PDF, em pontos */
export const LADO_MINIATURA_PDF = 34;
/** A foto embutida: 160 px de lado (nítida em 34 pt e leve: poucos KB) */
const PIXELS = 160;
const RAIO = 0.16;

/** A foto do cadastro quadrada, com os cantos arredondados sobre branco, em JPEG. Imagem que não abre: null */
export async function miniaturaQuadrada(bytes: Uint8Array): Promise<Uint8Array | null> {
  try {
    const r = Math.round(PIXELS * RAIO);
    const mascara = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${PIXELS}" height="${PIXELS}"><rect width="${PIXELS}" height="${PIXELS}" rx="${r}" ry="${r}" fill="#fff"/></svg>`);
    const recortada = await sharp(bytes, { failOn: "error" }).rotate().resize(PIXELS, PIXELS, { fit: "cover" })
      .ensureAlpha().composite([{ input: mascara, blend: "dest-in" }]).png().toBuffer();
    return new Uint8Array(await sharp(recortada).flatten({ background: "#ffffff" }).jpeg({ quality: 72 }).toBuffer());
  } catch {
    return null;
  }
}

/** A miniatura pronta para o PDF (embutida); sem foto ou foto que não abre: null (vai o ícone) */
export async function embutirMiniatura(pdf: PDFDocument, bytes: Uint8Array | null): Promise<PDFImage | null> {
  const quadrada = bytes ? await miniaturaQuadrada(bytes) : null;
  return quadrada ? pdf.embedJpg(quadrada).catch(() => null) : null;
}

/** O quadro de cantos arredondados (o contorno da foto e o do ícone) */
function quadro(d: Desenho, x: number, yTopo: number, lado: number) {
  const r = lado * RAIO, l = lado;
  const caminho = `M${r} 0H${l - r}A${r} ${r} 0 0 1 ${l} ${r}V${l - r}A${r} ${r} 0 0 1 ${l - r} ${l}H${r}A${r} ${r} 0 0 1 0 ${l - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`;
  d.pagina.drawSvgPath(caminho, { x, y: d.altura - yTopo, borderColor: C.borda, borderWidth: 0.6 });
}

/** Desenha a miniatura com o canto de cima à esquerda em (x, yTopo), y contado do topo da folha */
export function desenharMiniatura(d: Desenho, img: PDFImage | null, icone: IconeEquipamento | null | undefined, x: number, yTopo: number, lado = LADO_MINIATURA_PDF) {
  if (img) d.pagina.drawImage(img, { x, y: d.altura - yTopo - lado, width: lado, height: lado });
  else {
    const margem = lado * 0.16;
    iconeNoDesenho(d, icone, x + margem, yTopo + margem, lado - 2 * margem, C.acento);
  }
  quadro(d, x, yTopo, lado);
}
