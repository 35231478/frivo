/**
 * Leva de campo 05/12 (T2, item 20): a REDUÇÃO ÚNICA das fotos do app do técnico, no aparelho, antes de ir para a fila:
 * lado maior até 1600 px, alvo de ~200 KB, orientação certa (o `reduzirImagem` lê a orientação do EXIF). Desce pelos
 * degraus (qualidade, depois lado) até caber no alvo; nenhum coube: fica o menor. É o caminho de `processarFoto`
 * (toda foto do app) e serve para qualquer outra foto do app que precise ser reduzida (ex.: a etiqueta do cadastro).
 *
 * E a DATA ORIGINAL da foto escolhida da galeria: a do EXIF (DateTimeOriginal), senão a do arquivo (lastModified).
 */

// Importado junto (não na hora da foto): sem sinal, o import tardio não chegava e a foto se perdia (varredura, 22/12)
import { reduzirImagem } from "@/lib/imagem-cliente";

export const FOTO_APP = { ladoMax: 1600, alvoBytes: 200_000 } as const;
/** [lado maior, qualidade JPEG], do melhor para o menor */
export const DEGRAUS_FOTO_APP: readonly (readonly [lado: number, qualidade: number])[] = [[1600, 0.8], [1600, 0.7], [1600, 0.6], [1280, 0.6], [1024, 0.6]];

type Redutor = (f: Blob, lado: number, q: number) => Promise<{ imagem: { dataUrl: string } }>;
const bytesDe = (dataUrl: string) => Math.floor(((dataUrl.length - dataUrl.indexOf(",") - 1) * 3) / 4);

/** A foto reduzida (data URL JPEG) e a qualidade do degrau que coube (a marca d'água regrava com ela). */
export async function reduzirFotoApp(arquivo: Blob, reduzir?: Redutor): Promise<{ dataUrl: string; qualidade: number }> {
  const r: Redutor = reduzir ?? reduzirImagem;
  let atual = { dataUrl: "", qualidade: DEGRAUS_FOTO_APP[0][1] };
  for (const [lado, q] of DEGRAUS_FOTO_APP) {
    atual = { dataUrl: (await r(arquivo, lado, q)).imagem.dataUrl, qualidade: q };
    if (bytesDe(atual.dataUrl) <= FOTO_APP.alvoBytes) break;
  }
  return atual;
}

/* ───────── A data original (EXIF) ───────── */

/** "2026:11:12 14:30:05" (+ "-03:00" do OffsetTimeOriginal, se houver) → Date. Sem fuso no EXIF: o de Brasília. */
export function dataDoExif(texto: string, deslocamento?: string | null): Date | null {
  const m = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(texto.trim());
  if (!m || m[1] === "0000") return null;
  const fuso = deslocamento && /^[+-]\d{2}:\d{2}$/.test(deslocamento.trim()) ? deslocamento.trim() : "-03:00";
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}${fuso}`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Lê a data/hora em que a foto foi TIRADA do EXIF de um JPEG (DateTimeOriginal; senão DateTimeDigitized; senão o
 * DateTime da imagem). Só leitura do começo do arquivo; qualquer coisa fora do esperado = null (nunca lança).
 */
export function lerDataExif(buf: ArrayBuffer): Date | null {
  try {
    const v = new DataView(buf);
    if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return null;
    let p = 2;
    while (p + 4 <= v.byteLength) {
      if (v.getUint8(p) !== 0xff) return null;
      const marca = v.getUint8(p + 1);
      const tam = v.getUint16(p + 2);
      if (marca === 0xe1 && p + 10 <= v.byteLength && v.getUint32(p + 4) === 0x45786966 && v.getUint16(p + 8) === 0) return dataDoTiff(v, p + 10);
      if (marca === 0xda || marca === 0xd9) return null; // começou a imagem: sem EXIF
      p += 2 + tam;
    }
    return null;
  } catch {
    return null;
  }
}

function dataDoTiff(v: DataView, base: number): Date | null {
  const le = v.getUint16(base) === 0x4949; // "II" = little endian; "MM" = big endian
  const u16 = (o: number) => v.getUint16(base + o, le);
  const u32 = (o: number) => v.getUint32(base + o, le);
  const texto = (o: number, n: number) => {
    let s = "";
    for (let i = 0; i < n; i++) { const c = v.getUint8(base + o + i); if (!c) break; s += String.fromCharCode(c); }
    return s;
  };
  // As entradas de um IFD: tag → texto (ASCII) ou o número (ponteiro)
  const ifd = (o: number) => {
    const n = u16(o);
    const r = new Map<number, { texto?: string; numero?: number }>();
    for (let i = 0; i < n; i++) {
      const e = o + 2 + i * 12;
      const tag = u16(e), tipo = u16(e + 2), qtd = u32(e + 4);
      if (tipo === 2) r.set(tag, { texto: texto(qtd <= 4 ? e + 8 : u32(e + 8), qtd) });
      else if (tipo === 4) r.set(tag, { numero: u32(e + 8) });
    }
    return r;
  };
  const ifd0 = ifd(u32(4));
  const ptrExif = ifd0.get(0x8769)?.numero;
  const exif = ptrExif ? ifd(ptrExif) : new Map<number, { texto?: string }>();
  const original = exif.get(0x9003)?.texto, digitalizada = exif.get(0x9004)?.texto, daImagem = ifd0.get(0x0132)?.texto;
  if (original) return dataDoExif(original, exif.get(0x9011)?.texto);
  if (digitalizada) return dataDoExif(digitalizada, exif.get(0x9012)?.texto);
  return daImagem ? dataDoExif(daImagem, exif.get(0x9010)?.texto) : null;
}

/** A data original da foto escolhida da galeria: EXIF, senão a data do arquivo; nenhuma = null. */
export async function dataOriginalDaFoto(arquivo: Blob & { lastModified?: number }): Promise<Date | null> {
  try {
    const exif = lerDataExif(await arquivo.slice(0, 256 * 1024).arrayBuffer());
    if (exif) return exif;
  } catch { /* sem leitura: cai na data do arquivo */ }
  const q = Number(arquivo.lastModified);
  return Number.isFinite(q) && q > 0 ? new Date(q) : null;
}
