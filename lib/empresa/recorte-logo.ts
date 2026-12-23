/**
 * O recorte da logo antes de gravar (como no Conta Azul). Puro: a janela desenha com esta conta e a imagem gravada sai
 * dela, então o que aparece no quadro é o que fica.
 */
export type FormatoLogo = "original" | "quadrado";
export interface AjusteLogo { formato: FormatoLogo; /** 1 = a imagem no menor tamanho que cobre o quadro */ zoom: number; /** O centro do recorte, de 0 a 1 */ x: number; y: number }
export const AJUSTE_INICIAL: AjusteLogo = { formato: "original", zoom: 1, x: 0.5, y: 0.5 };
export const ZOOM_MAXIMO = 4;
/** O maior lado da imagem gravada: sobra para o PDF e fica longe do limite de 2 MB */
export const LADO_MAXIMO_LOGO = 1200;

const entre = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** O pedaço da imagem original (em pixels dela) que o ajuste mostra, sempre dentro da imagem */
export function recorteDaLogo(largura: number, altura: number, a: AjusteLogo) {
  const zoom = entre(a.zoom, 1, ZOOM_MAXIMO);
  const lado = Math.min(largura, altura);
  const w = (a.formato === "quadrado" ? lado : largura) / zoom, h = (a.formato === "quadrado" ? lado : altura) / zoom;
  return { x: entre(a.x * largura - w / 2, 0, largura - w), y: entre(a.y * altura - h / 2, 0, altura - h), w, h };
}

/** O tamanho da imagem gravada, sem ampliar a original */
export function saidaDaLogo(r: { w: number; h: number }) {
  const escala = Math.min(1, LADO_MAXIMO_LOGO / Math.max(r.w, r.h));
  return { w: Math.max(1, Math.round(r.w * escala)), h: Math.max(1, Math.round(r.h * escala)) };
}

/** Sem recorte nem aproximação, o arquivo escolhido vai como veio */
export const semRecorte = (largura: number, altura: number, a: AjusteLogo) => a.zoom <= 1 && (a.formato === "original" || largura === altura);

/** Arrastar `dx`/`dy` pixels no quadro de `quadro` px de largura: o novo centro, preso à imagem */
export function arrastarLogo(largura: number, altura: number, a: AjusteLogo, dx: number, dy: number, quadro: number): AjusteLogo {
  const r = recorteDaLogo(largura, altura, a);
  const escala = r.w / Math.max(1, quadro);
  const n = recorteDaLogo(largura, altura, { ...a, x: (r.x + r.w / 2 - dx * escala) / largura, y: (r.y + r.h / 2 - dy * escala) / altura });
  return { ...a, x: (n.x + n.w / 2) / largura, y: (n.y + n.h / 2) / altura };
}
