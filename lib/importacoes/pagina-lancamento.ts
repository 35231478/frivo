/**
 * IMPORTAÇÕES › a página de onde cada lançamento saiu (linha 35 da comparação com o Conta Azul). Um PDF com cinco notas
 * tem cinco lançamentos: a página abre a prévia no lugar certo e vai na observação da conta. A página que a leitura
 * informou é conferida no texto do próprio PDF, sem custo. Fica dentro da leitura guardada: não há coluna nova.
 */
import type { LeituraDocumento } from "@/lib/financeiro/documento-despesa";

const digitos = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");
/** O que só existe num documento: a chave da nota, a linha digitável e o código de barras */
const marcasUnicas = (l: LeituraDocumento) => [l.chaveNfe, l.linhaDigitavel, l.codigoBarras].map(digitos).filter((d) => d.length >= 40);

/**
 * Primeiro pelo que é único; depois, por valor e CNPJ de quem emitiu na mesma página. Sem achar (PDF digitalizado), vale
 * a informada, se ela existe no arquivo. Senão, null.
 */
export function paginaDoLancamento(l: LeituraDocumento, informada: unknown, textos: readonly string[], total: number): number | null {
  const nums = textos.map(digitos);
  for (const marca of marcasUnicas(l)) {
    const i = nums.findIndex((t) => t.includes(marca));
    if (i >= 0) return i + 1;
  }
  const valida = typeof informada === "number" && Number.isInteger(informada) && informada >= 1 && informada <= total ? informada : null;
  const cnpj = digitos(l.fornecedorDocumento);
  if (cnpj.length === 14 && l.valor != null) {
    const valor = l.valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const cabem = textos.flatMap((t, i) => (nums[i].includes(cnpj) && t.includes(valor) ? [i + 1] : []));
    // Duas notas iguais em páginas diferentes: a informada desempata
    if (cabem.length) return valida != null && cabem.includes(valida) ? valida : cabem[0];
  }
  return valida;
}

/**
 * A 2ª via da mesma nota (ou do mesmo boleto) no arquivo não é outro lançamento: fica a primeira. Só com a mesma chave ou
 * linha digitável E o mesmo valor, vencimento e descrição: as compras de uma fatura de cartão podem trazer todas o boleto dela.
 */
export function semSegundaVia(leituras: readonly LeituraDocumento[]): LeituraDocumento[] {
  const vistas = new Set<string>();
  return leituras.filter((l) => {
    const marcas = marcasUnicas(l).map((m) => [m, l.valor, l.vencimento, l.descricao ?? ""].join("|"));
    if (marcas.some((m) => vistas.has(m))) return false;
    marcas.forEach((m) => vistas.add(m));
    return true;
  });
}

/** O texto de cada página do PDF, sem IA. Protegido ou com defeito: vazio, e a página fica sem conferência */
export async function textosDoPdf(bytes: Uint8Array): Promise<{ textos: string[]; total: number }> {
  try {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const r = await extractText(await getDocumentProxy(new Uint8Array(bytes)), { mergePages: false });
    return { textos: r.text as string[], total: r.totalPages };
  } catch {
    return { textos: [], total: 0 };
  }
}

/** A observação da conta: "Importado de notas.pdf, página 3." A página só entra quando o arquivo tem mais de um lançamento */
export const observacaoDaConta = (nome: string, pagina: number | null | undefined, varios: boolean) => `Importado de ${nome}${varios && pagina ? `, página ${pagina}` : ""}.`;
