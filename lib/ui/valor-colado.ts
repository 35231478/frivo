/**
 * O número que veio na área de transferência, pronto para um campo brasileiro ("1234,56"), ou null quando não é número.
 * Com vírgula e ponto juntos, o último é o decimal: "1.234,56" e "1,234.56" são o mesmo valor. Só com ponto: uma ou duas
 * casas no fim são centavos ("1234.56"), três são milhar ("1.234" fica como veio, cada campo lê do seu jeito).
 */
export function valorColado(texto: string): string | null {
  // A primeira célula com alguma coisa: planilha separa por tabulação e quebra de linha
  let t = texto.split(/[\t\r\n]+/).map((c) => c.trim()).find(Boolean) ?? "";
  t = t.replace(/[\s\u00a0\u202f]/g, "").replace(/^(-?)R\$/i, "$1").replace(/%$/, "");
  if (!/^-?[\d.,]*\d[\d.,]*$/.test(t)) return null;
  const virgula = t.lastIndexOf(","), ponto = t.lastIndexOf(".");
  if (virgula >= 0 && ponto >= 0) {
    const [decimal, milhar] = virgula > ponto ? [",", "."] : [".", ","];
    t = t.split(milhar).join("");
    return t.split(decimal).length === 2 ? t.replace(decimal, ",") : null;
  }
  if (virgula !== t.indexOf(",") || ponto !== t.indexOf(".")) {
    // Só um tipo, repetido: milhar ("1.234.567" ou "1,234,567")
    return /^-?\d{1,3}([.,]\d{3})+$/.test(t) ? t.replace(/[.,]/g, "") : null;
  }
  return /^-?\d+\.\d{1,2}$/.test(t) ? t.replace(".", ",") : t;
}
