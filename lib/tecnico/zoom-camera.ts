/**
 * App de campo, item 3 (Edione, 19/12): a câmera do app tira várias fotos seguidas, com zoom por pinça, atalhos 1x e 2x,
 * lanterna e troca de câmera. Regras puras (a tela só desenha):
 *  - Zoom ÓPTICO/do sensor quando o aparelho oferece (`zoom` nas capacidades da trilha de vídeo: Android/Chrome);
 *  - Zoom DIGITAL no resto (iPhone no navegador): a prévia amplia o centro e a foto sai recortada do mesmo jeito.
 *    Para o zoom completo da câmera nativa, a câmera oferece "Usar câmera do celular" (input com capture).
 */

/** Zoom digital: até 4x (mais que isso a foto perde nitidez demais) */
export const ZOOM_DIGITAL_MAX = 4;
/** Zoom do aparelho: limita a 10x mesmo quando o sensor promete mais */
export const ZOOM_APARELHO_MAX = 10;

export interface FaixaZoom { min: number; max: number; aparelho: boolean }

/** A faixa de zoom: a do aparelho (quando ele diz que tem e vai além de 1x) ou a digital */
export function faixaDeZoom(capacidade: { min?: number; max?: number } | null | undefined): FaixaZoom {
  const min = Number(capacidade?.min), max = Number(capacidade?.max);
  if (Number.isFinite(min) && Number.isFinite(max) && max > Math.max(1, min)) {
    return { min: Math.max(min, 1), max: Math.min(max, ZOOM_APARELHO_MAX), aparelho: true };
  }
  return { min: 1, max: ZOOM_DIGITAL_MAX, aparelho: false };
}

export const limitarZoom = (z: number, f: Pick<FaixaZoom, "min" | "max">) => Math.min(f.max, Math.max(f.min, Number.isFinite(z) ? z : f.min));

/** A pinça: o zoom do começo do gesto vezes quanto os dedos abriram (ou fecharam) */
export function zoomDaPinca(inicial: number, distanciaInicial: number, distancia: number, f: Pick<FaixaZoom, "min" | "max">): number {
  if (!(distanciaInicial > 0) || !(distancia > 0)) return limitarZoom(inicial, f);
  return limitarZoom(Math.round(inicial * (distancia / distanciaInicial) * 10) / 10, f);
}

/** Os atalhos: 1x sempre; 2x quando a faixa chega lá */
export const atalhosDeZoom = (f: Pick<FaixaZoom, "min" | "max">) => [1, 2].filter((z) => z >= f.min && z <= f.max);

/** "1x", "2x", "1,5x" (o número do chip) */
export const textoZoom = (z: number) => `${(Math.round(z * 10) / 10).toString().replace(".", ",")}x`;

/** O chip que acende: o atalho igual ao zoom de agora (com folga de arredondamento) */
export const atalhoAtivo = (z: number, atalho: number) => Math.abs(z - atalho) < 0.05;

/** Zoom digital: o recorte do centro do quadro (o mesmo pedaço que a prévia mostra ampliado) */
export function recorteDoZoom(largura: number, altura: number, zoom: number): { sx: number; sy: number; sw: number; sh: number } {
  const z = Math.max(1, zoom);
  const sw = Math.round(largura / z), sh = Math.round(altura / z);
  return { sx: Math.round((largura - sw) / 2), sy: Math.round((altura - sh) / 2), sw, sh };
}

/** Rótulos da câmera (fora do JSX: a régua de textos longos) */
export const ROTULO_CAMERA_DO_CELULAR = "Usar câmera do celular";
export const ROTULO_PRONTO = (n: number) => `Pronto (${n})`;
export const ROTULO_APAGAR_FOTO = "Excluir foto";
export const MSG_FOTO_APAGADA = "Foto excluída.";
export const DICA_MINIATURA = "Toque numa foto para excluir.";
