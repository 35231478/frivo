/**
 * IMPORTAÇÕES › o boleto em PDF lido pelo texto do próprio arquivo, sem IA e sem custo: a linha digitável traz o valor e o
 * vencimento, com os dígitos verificadores conferidos. Serve para o que chega por e-mail (ninguém pediu a leitura) e para
 * a empresa sem a leitura de PDF. O PDF digitalizado (só imagem) não tem texto e segue como antes.
 *
 * O fornecedor só entra quando o CNPJ dele está escrito na página e já está no cadastro: a página também traz o CNPJ da
 * empresa e, às vezes, o do banco ou o do avalista. Sem ele, fica vazio, nunca inventado.
 */
import { cnpjValido } from "@/lib/documento";
import { lerBoletoDespesa, type LeituraDocumento } from "@/lib/financeiro/documento-despesa";
import { MAX_LANCAMENTOS_POR_ARQUIVO } from "@/lib/importacoes/tipos-lancamento";

export interface BoletoDaPagina { leitura: LeituraDocumento; cnpjs: string[] }

/** Dígitos com pontos, traços e espaços no meio, como a linha digitável é impressa */
const SEQUENCIA = /\d(?:[ .\-\u00a0]{0,3}\d){43,60}/g;
/** Como é impresso (com a barra) ou 14 dígitos sozinhos; com os dígitos verificadores conferidos (o último campo da linha digitável também tem 14) */
const CNPJ = /(?<![\d.])(?:\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}|\d{14})(?![\d.])/g;

/** A primeira linha digitável (47 ou 48 dígitos) ou código de barras (44) que passa nos dígitos verificadores */
function boletoNoTexto(texto: string, hoje: Date): LeituraDocumento | null {
  for (const trecho of texto.match(SEQUENCIA) ?? []) {
    const d = trecho.replace(/\D/g, "");
    // O número do banco ("001-9") ou outro campo pode estar colado na linha: procura dentro do trecho
    for (const n of [47, 48, 44]) {
      // O código de 44 tem um dígito verificador só: vale sozinho, nunca um pedaço de um trecho maior
      if (n === 44 && d.length !== 44) continue;
      for (let i = 0; i + n <= d.length; i++) {
        try {
          const l = lerBoletoDespesa(d.slice(i, i + n), hoje);
          // Sem valor e sem vencimento não há o que lançar, e uma sequência qualquer pode passar no dígito por acaso
          if (l.valor != null && (l.vencimento || n === 48)) return l;
        } catch { /* não é um boleto: tenta o próximo */ }
      }
    }
  }
  return null;
}

/** Os boletos do PDF, um por página, sem repetir o mesmo código (recibo do pagador e ficha de compensação) */
export function boletosDoTexto(textos: readonly string[], hoje: Date = new Date()): BoletoDaPagina[] {
  const r = new Map<string, BoletoDaPagina>();
  for (const [i, texto] of textos.entries()) {
    const l = boletoNoTexto(texto, hoje);
    if (!l || r.has(l.codigoBarras!)) continue;
    if (r.size >= MAX_LANCAMENTOS_POR_ARQUIVO) break;
    r.set(l.codigoBarras!, { leitura: { ...l, pagina: i + 1 }, cnpjs: [...new Set((texto.match(CNPJ) ?? []).map((c) => c.replace(/\D/g, "")).filter(cnpjValido))] });
  }
  return [...r.values()];
}
