/**
 * A logo que a empresa envia. A branca com fundo transparente (a versão para fundo escuro) some no papel, no PDF, no
 * portal e em toda tela branca: ganha um fundo escuro, e quem enviou fica sabendo. As outras ficam como vieram.
 */
import { neutro } from "@/lib/ui/tokens";

export const AVISO_LOGO_CLARA = "A logo é clara e tem fundo transparente: ganhou um fundo escuro para aparecer nos documentos.";
/** Pixel visível com brilho acima disto quase não se distingue do branco (contraste menor que 1,5 para 1) */
const BRILHO_CLARO = 212;

export async function prepararLogo(dataUrl: string): Promise<{ logo: string; aviso: string | null }> {
  const m = /^data:image\/(?:png|webp);base64,([\s\S]+)$/.exec(dataUrl);
  if (!m) return { logo: dataUrl, aviso: null };
  try {
    const sharp = (await import("sharp")).default;
    const bytes = Buffer.from(m[1], "base64");
    const { data } = await sharp(bytes).resize({ width: 200, height: 200, fit: "inside" }).ensureAlpha().toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
    let visiveis = 0, claros = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) continue;
      visiveis++;
      if (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2] > BRILHO_CLARO) claros++;
    }
    const total = data.length / 4;
    // Só a que é quase toda clara E deixa o fundo aparecer; logo branca com fundo próprio não muda
    if (!visiveis || visiveis > total * 0.95 || claros < visiveis * 0.95) return { logo: dataUrl, aviso: null };
    const { width = 400, height = 400 } = await sharp(bytes).metadata();
    const borda = Math.round(Math.min(width, height) * 0.12);
    const png = await sharp(bytes).extend({ top: borda, bottom: borda, left: borda, right: borda, background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .flatten({ background: neutro.texto }).png().toBuffer();
    return { logo: `data:image/png;base64,${png.toString("base64")}`, aviso: AVISO_LOGO_CLARA };
  } catch {
    return { logo: dataUrl, aviso: null };
  }
}
