import localFont from "next/font/local";

/**
 * R1 "Executado por": a LETRA DE RUBRICA do técnico sem assinatura cadastrada (o nome escrito numa cursiva sóbria
 * sobre a linha). É o MESMO arquivo que o PDF embute (lib/pdf/executado-por): Allura, recortada ao latim (português),
 * SIL Open Font License 1.1 (lib/pdf/fontes/OFL-allura.txt). Servida pelo próprio sistema, nunca de CDN.
 * Sem pré-carga: só baixa na página que mostra uma rubrica.
 */
export const rubrica = localFont({
  src: "../../lib/pdf/fontes/allura-latim.ttf",
  weight: "400",
  style: "normal",
  display: "swap",
  preload: false,
  fallback: ["cursive"],
});
