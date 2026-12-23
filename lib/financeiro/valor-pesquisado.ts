import { numeroDigitado } from "@/lib/forms/erros";

/**
 * O campo Pesquisar do financeiro também acha pelo valor, como no Conta Azul: "1.234,56", "1234,56", "R$ 1.234,56" ou
 * "1234". O valor é exato, no centavo. null = o texto não é um valor (continua valendo só como texto).
 */
export function valorPesquisado(texto: string | null | undefined): number | null {
  const t = (texto ?? "").trim();
  if (!/^(R\$\s*)?-?[\d.]+(,\d{1,2})?$/i.test(t)) return null;
  const n = numeroDigitado(t.replace("-", ""));
  return n !== null && n > 0 && n < 1e12 ? Math.round(n * 100) / 100 : null;
}
