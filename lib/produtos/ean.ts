/**
 * Frente F (item 4): o CÓDIGO DE BARRAS EAN-13 da etiqueta do produto, desenhado em SVG (sem biblioteca).
 * EAN-8, EAN-14 ou um código que não confere: a etiqueta mostra só os números.
 */

const L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const G = ["0100111", "0110011", "0011011", "0100001", "0011101", "0111001", "0000101", "0010001", "0001001", "0010111"];
const R = ["1110010", "1100110", "1101100", "1000010", "1011100", "1001110", "1010000", "1000100", "1001000", "1110100"];
/** A paridade dos 6 dígitos da esquerda, pelo 1º dígito */
const PARIDADE = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];

/** O dígito verificador de um EAN-13 (dos 12 primeiros) */
export function digitoEan13(doze: string): number {
  const soma = [...doze].reduce((s, d, i) => s + Number(d) * (i % 2 === 0 ? 1 : 3), 0);
  return (10 - (soma % 10)) % 10;
}

/** O EAN-13 do GTIN gravado (UPC-A de 12 dígitos ganha o 0 na frente); null = não dá para desenhar */
export function ean13DoGtin(gtin: string | null | undefined): string | null {
  const d = (gtin ?? "").replace(/\D/g, "");
  const treze = d.length === 12 ? `0${d}` : d;
  if (!/^\d{13}$/.test(treze)) return null;
  return digitoEan13(treze.slice(0, 12)) === Number(treze[12]) ? treze : null;
}

/** As 95 barras (1 = preta) de um EAN-13 válido */
export function barrasEan13(ean: string): string {
  const p = PARIDADE[Number(ean[0])];
  const esquerda = [...ean.slice(1, 7)].map((d, i) => (p[i] === "L" ? L : G)[Number(d)]).join("");
  const direita = [...ean.slice(7)].map((d) => R[Number(d)]).join("");
  return `101${esquerda}01010${direita}101`;
}

/** Os retângulos das barras (x e largura em módulos), juntando as barras pretas vizinhas */
export function retangulosEan13(ean: string): { x: number; w: number }[] {
  const b = barrasEan13(ean);
  const out: { x: number; w: number }[] = [];
  for (let i = 0; i < b.length; i++) {
    if (b[i] !== "1") continue;
    const ultimo = out[out.length - 1];
    if (ultimo && ultimo.x + ultimo.w === i) ultimo.w++;
    else out.push({ x: i, w: 1 });
  }
  return out;
}
