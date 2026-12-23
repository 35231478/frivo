import { mesmaUnidade } from "@/lib/estoque/preco";

/**
 * Conversão de unidade na compra, no cadastro do produto (como no Conta Azul): 1 [unidade da compra] = fator [unidade do
 * produto], de um fornecedor ou de qualquer um. Na nota, a escolha é nesta ordem: o que já foi aprendido para o código
 * do item, a conversão do fornecedor e a conversão geral.
 */
export interface ConversaoCompra { fornecedorId: string | null; unidade: string; fator: number }

export const MAX_CONVERSOES = 30;

/** O fator do cadastro para a unidade da nota; null = o cadastro não diz */
export function fatorDoCadastro(conversoes: readonly ConversaoCompra[] | null | undefined, unidadeNota: string, fornecedorId: string | null | undefined): number | null {
  const daUnidade = (conversoes ?? []).filter((c) => mesmaUnidade(c.unidade, unidadeNota) && c.fator > 0);
  const c = daUnidade.find((x) => x.fornecedorId && x.fornecedorId === fornecedorId) ?? daUnidade.find((x) => !x.fornecedorId);
  return c ? c.fator : null;
}

/** O que impede de gravar a lista; null = tudo certo */
export function erroDasConversoes(cs: readonly ConversaoCompra[], unidadeDoProduto?: string | null): string | null {
  for (const [i, c] of cs.entries()) {
    if (unidadeDoProduto && mesmaUnidade(c.unidade, unidadeDoProduto)) return `A unidade ${c.unidade} já é a do produto: não precisa de conversão.`;
    if (cs.some((o, j) => j < i && mesmaUnidade(o.unidade, c.unidade) && (o.fornecedorId ?? null) === (c.fornecedorId ?? null)))
      return `Conversão repetida: a unidade ${c.unidade} aparece duas vezes para o mesmo fornecedor.`;
  }
  return null;
}
