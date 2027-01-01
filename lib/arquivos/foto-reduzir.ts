/**
 * FOTO DO EQUIPAMENTO — reduzir no servidor para IDENTIFICAÇÃO (puro: só a imagem, sem banco nem armazenamento).
 * Lado maior até 800 px, JPEG em degraus de qualidade até ~60 KB, com a orientação do celular aplicada e os metadados
 * (GPS, aparelho) retirados. JPEG e não WebP: os PDFs (pdf-lib) só leem JPEG/PNG, e o JPEG abre em qualquer aparelho.
 *
 * `reduzirMiniatura`: a mesma redução, menor (lado maior até 320 px, ~20 KB), para a grade de fotos da página do
 * relatório; a foto do tamanho de impressão (`reduzirFoto`) só abre no toque.
 *
 * `reduzirFotoPdf`: a foto DENTRO DO PDF do relatório (teste de campo 05/12: 215 fotos davam 7,2 MB, pesado no
 * celular em 4G): lado maior até 600 px, qualidade ~60, alvo de ~14 KB por foto (200 fotos abaixo de 3 MB).
 */
export const LADO_MAX_FOTO = 800;
export const ALVO_BYTES_FOTO = 60 * 1024;
export const LADO_MINIATURA = 320;
export const ALVO_BYTES_MINIATURA = 20 * 1024;
export const LADO_FOTO_PDF = 600;
export const ALVO_BYTES_FOTO_PDF = 14 * 1024;
/** Teto de pixels da imagem de ENTRADA (contra "bomba" de descompressão): 40 MP cobre qualquer câmera de celular */
const MAX_PIXELS_ENTRADA = 40_000_000;
/** Degraus: [lado maior, qualidade]. Para no primeiro que couber no alvo; nenhum coube → o menor deles */
const DEGRAUS: [number, number][] = [[LADO_MAX_FOTO, 72], [LADO_MAX_FOTO, 62], [LADO_MAX_FOTO, 52], [640, 50], [560, 42]];
/** A foto da OS: o mesmo tamanho da foto da galeria no app (lib/imagem-cliente) */
const DEGRAUS_OS: [number, number][] = [[1280, 75], [1280, 65], [1024, 65], [1024, 50]];
const ALVO_BYTES_OS = 400 * 1024;
const DEGRAUS_MINIATURA: [number, number][] = [[LADO_MINIATURA, 72], [LADO_MINIATURA, 60], [LADO_MINIATURA, 50], [240, 45]];
const DEGRAUS_PDF: [number, number][] = [[LADO_FOTO_PDF, 60], [LADO_FOTO_PDF, 52], [LADO_FOTO_PDF, 45], [520, 42]];

async function reduzir(bytes: Uint8Array, degraus: [number, number][], alvo: number): Promise<Uint8Array | null> {
  try {
    const sharp = (await import("sharp")).default;
    let menor: Uint8Array | null = null;
    for (const [lado, qualidade] of degraus) {
      const saida = await sharp(bytes, { limitInputPixels: MAX_PIXELS_ENTRADA, failOn: "error" })
        .rotate() // a orientação que o celular gravou no EXIF; os metadados não vão para a saída
        .resize(lado, lado, { fit: "inside", withoutEnlargement: true })
        .flatten({ background: "#ffffff" }) // PNG transparente não vira fundo preto
        .jpeg({ quality: qualidade, mozjpeg: true })
        .toBuffer();
      const b = new Uint8Array(saida);
      if (!menor || b.length < menor.length) menor = b;
      if (b.length <= alvo) break;
    }
    return menor;
  } catch {
    return null;
  }
}

/** Reduz para identificação (JPEG). null = não deu para ler a imagem aqui (formato que o servidor não abre, corrompida) */
export function reduzirFoto(bytes: Uint8Array): Promise<Uint8Array | null> {
  return reduzir(bytes, DEGRAUS, ALVO_BYTES_FOTO);
}

/** A foto que chega pelo WhatsApp e entra na OS (JPEG, lado maior até 1280 px). null = imagem ilegível */
export function reduzirFotoDaOs(bytes: Uint8Array): Promise<Uint8Array | null> {
  return reduzir(bytes, DEGRAUS_OS, ALVO_BYTES_OS);
}

/** Para dentro do PDF (JPEG, lado maior até 600 px, ~14 KB). null = imagem ilegível */
export function reduzirFotoPdf(bytes: Uint8Array): Promise<Uint8Array | null> {
  return reduzir(bytes, DEGRAUS_PDF, ALVO_BYTES_FOTO_PDF);
}

/** A miniatura (JPEG, lado maior até 320 px), com a mesma orientação e sem metadados. null = imagem ilegível */
export function reduzirMiniatura(bytes: Uint8Array): Promise<Uint8Array | null> {
  return reduzir(bytes, DEGRAUS_MINIATURA, ALVO_BYTES_MINIATURA);
}
