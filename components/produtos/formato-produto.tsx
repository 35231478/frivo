/**
 * Frente F (item 6): a coluna Formato da lista de produtos, como no Conta Azul: Simples, Com variação (quantas ativas)
 * ou Variação (de qual produto).
 */
interface ProdutoDaLista { produtoPaiId?: string | null; produtoPai?: { nome: string } | null; variacaoAtributos?: unknown; _count?: { variacoes?: number } }

export function FormatoDoProduto({ produto: item }: { produto: Record<string, unknown> }) {
  const produto = item as ProdutoDaLista;
  if (produto.produtoPaiId) {
    return <span className="text-ink-muted" title={produto.produtoPai?.nome ? `Variação de ${produto.produtoPai.nome}` : undefined} data-formato="variacao">Variação</span>;
  }
  const n = produto._count?.variacoes ?? 0;
  if (n > 0 || (Array.isArray(produto.variacaoAtributos) && produto.variacaoAtributos.length)) {
    return <span className="text-ink" data-formato="com-variacao">Com variação ({n})</span>;
  }
  return <span className="text-ink-muted" data-formato="simples">Simples</span>;
}
