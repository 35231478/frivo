/**
 * A COR DA EMPRESA nos documentos: a mesma do portal (Configurações › Portal do cliente), escurecida até o texto branco
 * sobre ela ficar legível. Sem cor escolhida, ou com uma cor inválida, vale a do sistema. Regra pura.
 */
import { acento, contraste } from "@/lib/ui/tokens";

/** O contraste mínimo do texto branco sobre a cor (o WCAG AA pede 4,5) */
export const CONTRASTE_DO_DOCUMENTO = 4.8;

const RE_COR = /^#[0-9a-f]{6}$/i;
const emHex = (rgb: readonly number[]) => `#${rgb.map((c) => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, "0")).join("")}`;
const emRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

function paraHsl([r, g, b]: number[]): [number, number, number] {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return [0, 0, l];
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, d / (1 - Math.abs(2 * l - 1)), l];
}
function deHsl([h, s, l]: [number, number, number]): number[] {
  const a = s * Math.min(l, 1 - l);
  return [0, 8, 4].map((n) => { const k = (n + h * 12) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); });
}

export interface CoresDoDocumento {
  /** Títulos, barra do total e cabeçalho da tabela */
  cor: string;
  /** O fundo leve das faixas e dos rótulos */
  faixa: string;
  /** Os fios */
  linha: string;
}

export function coresDoDocumento(escolhida: string | null | undefined): CoresDoDocumento {
  let cor = RE_COR.test(escolhida?.trim() ?? "") ? escolhida!.trim().toLowerCase() : acento.DEFAULT.toLowerCase();
  const [h, s, l] = paraHsl(emRgb(cor));
  for (let claro = l - 0.02; contraste("#ffffff", cor) < CONTRASTE_DO_DOCUMENTO; claro -= 0.02) cor = emHex(deHsl([h, s, Math.max(0, claro)]));
  const rgb = emRgb(cor), mistura = (a: number) => emHex(rgb.map((c) => 1 - (1 - c) * a));
  return { cor, faixa: mistura(0.07), linha: mistura(0.32) };
}
