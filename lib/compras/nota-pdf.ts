/** A NOTA EM PDF (DANFE) na importação: do texto do arquivo sai a chave de acesso, e dela o número, a série e o emitente. */
import { chaveValida } from "@/lib/compras/nfe";
import { diaValido } from "@/lib/financeiro/parcelas";

export const TAMANHO_MAX_PDF = 4 * 1024 * 1024;

/** A chave da NF-e (modelo 55, dígito verificador certo) escrita no texto, junta ou em blocos de quatro; null = não achou */
export function chaveNoTexto(texto: string): string | null {
  for (const trecho of texto.match(/\d(?:[\s.\-/]{0,3}\d){43,}/g) ?? []) {
    const digitos = trecho.replace(/\D/g, "");
    // Outro número pode estar colado antes ou depois da chave: confere cada janela de 44
    for (let i = 0; i + 44 <= digitos.length; i++) {
      const chave = digitos.slice(i, i + 44);
      if (chave.slice(20, 22) === "55" && chaveValida(chave)) return chave;
    }
  }
  return null;
}

/** A data de emissão ("AAAA-MM-DD"), só quando ela é do mês que a chave diz; a data de saída e os vencimentos não servem */
export function emissaoNoTexto(texto: string, chave: string): string | null {
  const mes = `20${chave.slice(2, 4)}-${chave.slice(4, 6)}`;
  const doMes = [...new Set([...texto.matchAll(/\b(\d{2})\/(\d{2})\/(\d{4})\b/g)].map((m) => `${m[3]}-${m[2]}-${m[1]}`))].filter((d) => d.startsWith(mes) && diaValido(d));
  return doMes.sort()[0] ?? null;
}

/** A Nova compra já com o fornecedor, a data e o número da nota */
export const hrefDigitarNota = (d: { fornecedorId: string | null; numero: string; serie: string; emissao: string | null }) =>
  `/compras/pedidos/novo?${new URLSearchParams({ movimento: "COMPRA", ...(d.fornecedorId && { fornecedorId: d.fornecedorId }), referencia: `NF ${d.numero}/${d.serie}`, ...(d.emissao && { data: d.emissao }) })}`;
