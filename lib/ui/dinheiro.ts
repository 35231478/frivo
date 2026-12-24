/**
 * Campo de dinheiro (components/ui/input-dinheiro): o texto que a pessoa digita ↔ o número em reais.
 * Regras puras, testadas em tests/unit/nova-receita-regras.test.ts.
 */

/**
 * "1.850,00" → 1850; "1850,5" → 1850.5; "R$ 0,05" → 0.05; "1850.50" → 1850.5 (ponto com 1 ou 2 casas no fim vale
 * como vírgula: quem cola de planilha); "1.850" → 1850 (ponto com 3 casas é milhar). Vazio ou inválido → null.
 * `comSinal`: o saldo da conta pode ser negativo ("-250,00" → -250); nos outros campos, o sinal é inválido.
 */
export function lerDinheiro(texto: string | null | undefined, comSinal = false): number | null {
  let t = String(texto ?? "").replace(/R\$|\s/g, "");
  if (comSinal && /^[-−]/.test(t)) {
    const n = lerDinheiro(t.slice(1));
    return n ? -n : n;
  }
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d*\.\d{1,2}$/.test(t)) { /* ponto decimal */ }
  else t = t.replace(/\./g, "");
  if (!/^\d*\.?\d*$/.test(t) || t === ".") return null;
  const n = Number(t);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

const DUAS_CASAS = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 1850 → "1.850,00" (sem o R$, que fica fora do campo) */
export const textoDinheiro = (n: number | null | undefined) =>
  n == null || !Number.isFinite(n) ? "" : DUAS_CASAS.format(n);

/** Só o que pode aparecer num valor: dígitos, um separador e a pontuação de milhar */
export const limparDigitacaoDinheiro = (t: string, comSinal = false) =>
  (comSinal && /^\s*(R\$)?\s*[-−]/.test(t) ? "-" : "") + t.replace(/[^\d.,]/g, "");
