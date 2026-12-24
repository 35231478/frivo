import { OPCOES_UNIDADE_PADRAO } from "@/lib/estoque/unidades-medida";

/**
 * As unidades de medida do produto (prova das funções, linha 98): as que a loja de climatização usa no dia a dia. O valor
 * gravado é o código curto; o que já está gravado fora da lista continua valendo. A lista é a mesma do cadastro de
 * Unidades de medida; a tela troca pelas unidades cadastradas da empresa (`unidadeDaEmpresa`).
 */
export const UNIDADES_PRODUTO: { value: string; label: string }[] = OPCOES_UNIDADE_PADRAO;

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
