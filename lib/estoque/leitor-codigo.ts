/**
 * Leitura de CÓDIGO DE BARRAS do produto (EAN-13/8, UPC, Code 128…) na contagem de estoque. O motor é o
 * `BarcodeDetector` do navegador (Android/Chrome lê; o iPhone não tem). Sem ele, lê só QR (jsQR, lib/qr/leitor), e a
 * pessoa busca pelo nome ou digita o código. Tudo no aparelho: lê sem sinal.
 */
export const FORMATOS_BARRAS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf", "qr_code"] as const;

interface ClasseBarcodeDetector {
  new (o: { formats: string[] }): { detect: (fonte: unknown) => Promise<{ rawValue?: string }[]> };
  getSupportedFormats?: () => Promise<string[]>;
}

/** O detector nativo com os formatos de produto que o aparelho lê; null = só QR (jsQR) */
export async function detectorDeBarras(): Promise<((fonte: HTMLVideoElement) => Promise<string | null>) | null> {
  const Classe = (globalThis as { BarcodeDetector?: ClasseBarcodeDetector }).BarcodeDetector;
  if (typeof Classe !== "function") return null;
  try {
    const suportados = typeof Classe.getSupportedFormats === "function" ? await Classe.getSupportedFormats() : [...FORMATOS_BARRAS];
    const formats = FORMATOS_BARRAS.filter((f) => suportados.includes(f));
    if (!formats.some((f) => f !== "qr_code")) return null;
    const d = new Classe({ formats: [...formats] });
    return async (fonte) => { const v = (await d.detect(fonte))[0]?.rawValue; return typeof v === "string" && v.trim() ? v.trim() : null; };
  } catch {
    return null;
  }
}
