/**
 * O preço digitado no orçamento, oferecido ao cadastro (decisão de 01/01/2027). Nunca vai sozinho: a tela mostra "Salvar no
 * cadastro" e a pessoa escolhe. Puro.
 */
export interface LinhaDoPreco {
  catalogoId?: string | null; valorUnitario: number; precoDigitado?: boolean; derivada?: unknown; origemPreco?: string;
}

/**
 * O preço a oferecer, ou null. Só o que a pessoa digitou nesta tela, em item do cadastro, diferente do preço de lá. O preço
 * da tabela do cliente é dele, e o da peça vem dos materiais do serviço: nenhum dos dois vira o preço de todos.
 */
export function precoParaOCadastro(l: LinhaDoPreco, noCadastro: unknown): number | null {
  if (!l.precoDigitado || !l.catalogoId || l.derivada || l.origemPreco === "contrato") return null;
  const preco = Math.round(Number(l.valorUnitario) * 100) / 100;
  if (!(preco > 0)) return null;
  return noCadastro != null && Math.round(Number(noCadastro) * 100) === Math.round(preco * 100) ? null : preco;
}
