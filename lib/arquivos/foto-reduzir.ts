/**
 * FOTO DO EQUIPAMENTO — reduzir no servidor para IDENTIFICAÇÃO (puro: só a imagem, sem banco nem armazenamento).
 * Lado maior até 800 px, JPEG em degraus de qualidade até ~60 KB, com a orientação do celular aplicada e os metadados
 * (GPS, aparelho) retirados. JPEG e não WebP: os PDFs (pdf-lib) só leem JPEG/PNG, e o JPEG abre em qualquer aparelho.
 */
export const LADO_MAX_FOTO = 800;
export const ALVO_BYTES_FOTO = 60 * 1024;
/** Teto de pixels da imagem de ENTRADA (contra "bomba" de descompressão): 40 MP cobre qualquer câmera de celular */
const MAX_PIXELS_ENTRADA = 40_000_000;
/** Degraus: [lado maior, qualidade]. Para no primeiro que couber no alvo; nenhum coube → o menor deles */
const DEGRAUS: [number, number][] = [[LADO_MAX_FOTO, 72], [LADO_MAX_FOTO, 62], [LADO_MAX_FOTO, 52], [640, 50], [560, 42]];

/** Reduz para identificação (JPEG). null = não deu para ler a imagem aqui (formato que o servidor não abre, corrompida) */
export async function reduzirFoto(bytes: Uint8Array): Promise<Uint8Array | null> {
  try {
    const sharp = (await import("sharp")).default;
    let menor: Uint8Array | null = null;
    for (const [lado, qualidade] of DEGRAUS) {
      const saida = await sharp(bytes, { limitInputPixels: MAX_PIXELS_ENTRADA, failOn: "error" })
        .rotate() // a orientação que o celular gravou no EXIF; os metadados não vão para a saída
        .resize(lado, lado, { fit: "inside", withoutEnlargement: true })
        .flatten({ background: "#ffffff" }) // PNG transparente não vira fundo preto
        .jpeg({ quality: qualidade, mozjpeg: true })
        .toBuffer();
      const b = new Uint8Array(saida);
      if (!menor || b.length < menor.length) menor = b;
      if (b.length <= ALVO_BYTES_FOTO) break;
    }
    return menor;
  } catch {
    return null;
  }
}

