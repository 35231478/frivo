/** Frivo IA, "Fechar a OS falando": a quantidade dita na unidade do cadastro ("200 g" num produto em kg). Puro */
import { chaveSigla, UNIDADES_PADRAO } from "@/lib/estoque/unidades-medida";

/** O que a pessoa diz → a sigla do cadastro */
const DITAS: Record<string, string> = {
  metro: "m", mt: "m", mts: "m", quilo: "kg", kilo: "kg", quilograma: "kg", grama: "g", litro: "l", lt: "l", mililitro: "ml", centimetro: "cm", milimetro: "mm",
  barra: "br", peca: "pc", pç: "pc", pec: "pc", unidade: "un", und: "un", caixa: "cx", rolo: "rl", lata: "lt", tubo: "tb", cilindro: "cil", galao: "gl", pacote: "pct", conjunto: "cj",
};
const SIGLAS = new Set([...UNIDADES_PADRAO.map((u) => u.sigla), "cm", "mm"]);
/** Contar "2 peças" e "2 unidades" é a mesma coisa */
const CONTADAS = new Set(["un", "pc"]);
/** Quanto vale na unidade de base: só peso, volume e comprimento se convertem */
const BASE: Record<string, [string, number]> = { kg: ["g", 1000], g: ["g", 1], l: ["ml", 1000], ml: ["ml", 1], m: ["mm", 1000], cm: ["mm", 10], mm: ["mm", 1] };

export function siglaDita(u: string): string {
  const s = chaveSigla(u).replace(/\.$/, "");
  return DITAS[s] ?? DITAS[s.replace(/s$/, "")] ?? (SIGLAS.has(s) ? s : s.replace(/s$/, ""));
}

/** A quantidade na unidade do cadastro; null quando não dá para saber (metro num produto vendido em barra) */
export function naUnidadeDoCadastro(quantidade: number, dita: string | undefined, cadastro: string): number | null {
  if (!dita) return quantidade;
  const de = siglaDita(dita), para = chaveSigla(cadastro);
  if (de === para || siglaDita(cadastro) === de || (CONTADAS.has(de) && CONTADAS.has(para))) return quantidade;
  const a = BASE[de], b = BASE[para];
  return a && b && a[0] === b[0] ? Math.round((quantidade * a[1] / b[1]) * 1000) / 1000 : null;
}
