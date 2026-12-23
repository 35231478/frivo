/**
 * As unidades de medida do produto (prova das funções, linha 98): as que a loja de climatização usa no dia a dia. O valor
 * gravado é o código curto; o que já está gravado fora da lista continua valendo.
 */
export const UNIDADES_PRODUTO: { value: string; label: string }[] = [
  { value: "un", label: "Unidade (un)" }, { value: "kg", label: "Quilograma (kg)" },
  { value: "m", label: "Metro linear (m)" }, { value: "m2", label: "Metro quadrado (m²)" },
  { value: "br", label: "Barra (br)" }, { value: "cx", label: "Caixa (cx)" }, { value: "cil", label: "Cilindro (cil)" },
  { value: "cj", label: "Conjunto (cj)" }, { value: "gl", label: "Galão (gl)" }, { value: "g", label: "Grama (g)" },
  { value: "kit", label: "Kit (kit)" }, { value: "lt", label: "Lata (lt)" }, { value: "l", label: "Litro (l)" },
  { value: "m3", label: "Metro cúbico (m³)" }, { value: "ml", label: "Mililitro (ml)" }, { value: "pct", label: "Pacote (pct)" },
  { value: "par", label: "Par (par)" }, { value: "pc", label: "Peça (pc)" }, { value: "rl", label: "Rolo (rl)" }, { value: "sc", label: "Saco (sc)" }, { value: "tb", label: "Tubo (tb)" },
];

/** Como a nota do fornecedor escreve cada unidade. "LT" fica de fora: serve para lata e para litro */
const DA_NOTA: Record<string, string> = {
  un: "un", und: "un", unid: "un", unidade: "un", pc: "pc", pca: "pc", peca: "pc", kg: "kg", quilo: "kg", g: "g", gr: "g",
  m: "m", mt: "m", mts: "m", metro: "m", metros: "m", m2: "m2", m3: "m3", br: "br", barra: "br", cx: "cx", caixa: "cx", cil: "cil", cilindro: "cil",
  cj: "cj", conj: "cj", conjunto: "cj", gl: "gl", galao: "gl", kit: "kit", lata: "lt", l: "l", litro: "l", litros: "l", ml: "ml",
  pct: "pct", pacote: "pct", par: "par", pr: "par", rl: "rl", rolo: "rl", sc: "sc", saco: "sc", tb: "tb", tubo: "tb",
};

/** A unidade da nota no código do cadastro ("ROLO" → rl). Sem correspondência certa, fica como veio (até 10 caracteres) */
export function unidadeDaNota(u: string | null | undefined): string {
  const cru = (u ?? "").trim().slice(0, 10);
  const chave = cru.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f.]/g, "").replace("²", "2").replace("³", "3");
  return DA_NOTA[chave] ?? (cru || "un");
}
