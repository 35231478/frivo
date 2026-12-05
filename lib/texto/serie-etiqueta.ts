/**
 * Correção T3 (campo 05/12): o nº de série escrito na etiqueta, pelo RÓTULO que vem antes dele. Puro (aparelho,
 * servidor e testes). Rótulos aceitos (maiúsculas e acentos não contam): "S/N", "N/S", "Serial", "Serial No",
 * "Serial Nº", "Serial Number", "Nº de série", "No de serie", "N. Série", "Número de série", "Série".
 * O valor precisa ter ao menos um dígito (não pega "Série Eco", nem palavra solta).
 */
const ROTULO = String.raw`(?:serial\s*(?:no|n[º°]|nr|number|num)\.?(?=[\s:.#\-])|serial|numero\s+de\s+serie|(?:n(?:o|º|°|r)?\.?\s*(?:de\s+)?)?serie|s\s*\/\s*n|n\s*\/\s*s)`;
const ROTULO_E_VALOR = new RegExp(String.raw`(?:^|[^a-z0-9])${ROTULO}\s*[:.#\-]?\s*([a-z0-9][a-z0-9\-\/]{3,39})`, "gi");

/** O primeiro nº de série com rótulo no texto; null quando não há */
export function serieDoTexto(texto: string | null | undefined): string | null {
  const t = (texto ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "");
  for (const m of t.matchAll(ROTULO_E_VALOR)) {
    const v = m[1].replace(/[\-\/]+$/, "");
    if (/\d/.test(v) && v.length >= 4) return v;
  }
  return null;
}
