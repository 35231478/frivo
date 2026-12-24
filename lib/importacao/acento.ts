/**
 * Acento quebrado da planilha de outro sistema (puro): o arquivo salvo em UTF-8 e aberto como Windows-1252 troca
 * "Clínica São José" por "ClÃ­nica SÃ£o JosÃ©". A leitura desfaz a troca, na célula e no cabeçalho, e a linha avisa.
 * O caractere que já se perdeu ("Cl\uFFFDnica") não tem volta: só o aviso.
 */
import type { Celula, Tabela } from "@/lib/folha/planilha";

/** Os caracteres que o Windows-1252 põe nos bytes 0x80 a 0x9F */
const CP1252: Record<string, number> = {
  "€": 0x80, "‚": 0x82, "ƒ": 0x83, "„": 0x84, "…": 0x85, "†": 0x86, "‡": 0x87, "ˆ": 0x88, "‰": 0x89, "Š": 0x8a, "‹": 0x8b, "Œ": 0x8c, "Ž": 0x8e,
  "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "˜": 0x98, "™": 0x99, "š": 0x9a, "›": 0x9b, "œ": 0x9c, "ž": 0x9e, "Ÿ": 0x9f,
};
const RESTO = `[\\u0080-\\u00BF${Object.keys(CP1252).join("")}]`;
/** Um caractere de dois bytes (Ã©, Âº) ou de três (â€“). A aspa que fecha a palavra ("MAÇÃ”) não faz parte dele */
const QUEBRADO = new RegExp(`â€${RESTO}|[ÂÃ](?!”(?!\\p{L}))${RESTO}`, "gu");
const byte = (c: string) => CP1252[c] ?? c.charCodeAt(0);

export function consertarAcento(t: string): string {
  if (!/[ÂÃâ]/.test(t)) return t;
  return t.replace(QUEBRADO, (m) => {
    try { return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from([...m].map(byte))); } catch { return m; }
  });
}
/** O acento que se perdeu ao salvar o arquivo */
export const acentoPerdido = (t: string) => t.includes("\uFFFD");

export const consertarLinha = (l: Celula[]): Celula[] => l.map((c) => (typeof c === "string" ? consertarAcento(c) : c));
export const consertarTabela = (t: Tabela): Tabela => t.map(consertarLinha);

/** O aviso da linha: o que foi corrigido ou o que ficou ilegível (vazio = nada a dizer) */
export function avisoDeAcento(antes: Celula[], depois: Celula[]): string | null {
  const perdido = depois.find((c): c is string => typeof c === "string" && acentoPerdido(c));
  if (perdido) return `Acento ilegível em “${perdido.trim().slice(0, 60)}”. Corrija na planilha.`;
  const i = depois.findIndex((c, k) => c !== antes[k]);
  return i < 0 ? null : `Acento corrigido: “${String(depois[i]).trim().slice(0, 60)}”. Confira.`;
}
