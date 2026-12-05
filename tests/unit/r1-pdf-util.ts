/**
 * Ajuda dos testes do PDF com fotos (teste de campo 05/12, PR R1): fotos fictícias geradas com sharp (paisagem, EM PÉ
 * e com EXIF de rotação) e a leitura do PDF na ORDEM do desenho (texto e imagem, página a página), para conferir que
 * todo equipamento tem foto, que nenhuma imagem passa do rodapé e que nenhum título fica sozinho no fim da folha.
 */
import sharp from "sharp";
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFRef, decodePDFRawStream } from "pdf-lib";

/** Uma foto de celular fictícia (JPEG, ~200 KB): manchas suaves de cor, como uma foto de verdade comprime */
export async function fotoFicticia(largura: number, altura: number, semente: number, op: { orientacao?: number } = {}): Promise<Uint8Array> {
  const base = await sharp({ create: { width: 64, height: 48, channels: 3, background: "#808080", noise: { type: "gaussian", mean: 100 + (semente % 50), sigma: 60 } } }).png().toBuffer();
  let s = sharp(base).resize(largura, altura, { kernel: "cubic" }).jpeg({ quality: 88 });
  if (op.orientacao) s = s.withMetadata({ orientation: op.orientacao });
  return new Uint8Array(await s.toBuffer());
}

/**
 * Uma foto fictícia DIFÍCIL de comprimir (textura grossa e grão fino, como parede, grelha e cabos fotografados): a
 * medida de tamanho do PDF não fica otimista com as manchas suaves de `fotoFicticia`.
 */
export async function fotoTexturizada(largura: number, altura: number, semente: number, op: { orientacao?: number } = {}): Promise<Uint8Array> {
  const ruido = (sigma: number) => sharp({ create: { width: largura, height: altura, channels: 3, background: "#808080", noise: { type: "gaussian", mean: 110 + (semente % 40), sigma } } });
  const grossa = await ruido(70).blur(6).linear(2.2, -150).png().toBuffer();
  const fina = await ruido(50).blur(0.6).png().toBuffer();
  let s = sharp(grossa).composite([{ input: fina, blend: "soft-light" }]).jpeg({ quality: 88 });
  if (op.orientacao) s = s.withMetadata({ orientation: op.orientacao });
  return new Uint8Array(await s.toBuffer());
}

export const comoDataUrl =(b: Uint8Array, tipo = "image/jpeg") => `data:${tipo};base64,${Buffer.from(b).toString("base64")}`;

export type Peca = { texto: string } | { imagem: string; x: number; y: number; w: number; h: number };

/** O conteúdo de cada página na ordem em que foi desenhado: os textos e as imagens (com posição e tamanho) */
export async function pecasPorPagina(bytes: Uint8Array): Promise<Peca[][]> {
  const doc = await PDFDocument.load(bytes);
  const win = new TextDecoder("windows-1252");
  return doc.getPages().map((p) => {
    const c = p.node.get(PDFName.of("Contents"));
    const refs = c instanceof PDFArray ? c.asArray() : [c];
    let fluxo = "";
    for (const r of refs) {
      const s = doc.context.lookup(r as PDFRef);
      if (s instanceof PDFRawStream) fluxo += Buffer.from(decodePDFRawStream(s).decode()).toString("latin1") + "\n";
    }
    const pecas: Peca[] = [];
    // A matriz atual (q/Q empilham; cm multiplica): a imagem ocupa o quadrado unitário transformado por ela
    type M = [number, number, number, number, number, number];
    let ctm: M = [1, 0, 0, 1, 0, 0];
    const pilha: M[] = [];
    const vezes = (m: M, n: M): M => [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3], m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
    const N = "(-?[\\d.]+)";
    const re = new RegExp(`<([0-9A-Fa-f]+)>\\s*Tj|${N} ${N} ${N} ${N} ${N} ${N} cm|\\/(\\S+) Do|(?:^|\\s)(q|Q)(?=\\s)`, "g");
    for (const m of fluxo.matchAll(re)) {
      if (m[1]) pecas.push({ texto: win.decode(Buffer.from(m[1], "hex")) });
      else if (m[2]) ctm = vezes([2, 3, 4, 5, 6, 7].map((i) => Number(m[i])) as M, ctm);
      else if (m[8]) pecas.push({ imagem: m[8], x: ctm[4], y: ctm[5], w: ctm[0], h: ctm[3] });
      else if (m[9] === "q") pilha.push(ctm);
      else if (m[9] === "Q") ctm = pilha.pop() ?? [1, 0, 0, 1, 0, 0];
    }
    return pecas;
  });
}

/** Largura e altura (em pixels) de cada imagem embutida no PDF */
export async function imagensDoPdf(bytes: Uint8Array): Promise<{ largura: number; altura: number; bytes: number }[]> {
  const doc = await PDFDocument.load(bytes);
  const out: { largura: number; altura: number; bytes: number }[] = [];
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream)) continue;
    const d = obj.dict as PDFDict;
    if (d.get(PDFName.of("Subtype"))?.toString() !== "/Image") continue;
    out.push({ largura: Number(d.get(PDFName.of("Width"))?.toString()), altura: Number(d.get(PDFName.of("Height"))?.toString()), bytes: obj.contents.length });
  }
  return out;
}
