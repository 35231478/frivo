"use client";

import type { GrupoFormProps } from "@/components/cadastros/cadastro-padrao";
import { GrupoDuasColunas } from "@/components/cadastros/cadastro-padrao";
import { FORMATOS_PRODUTO, LABEL_FORMATO, formatoDoProduto, type FormatoProduto } from "@/lib/produtos/formato";
import { cn } from "@/lib/utils";

/**
 * Frente F (item 6): a coluna Formato da lista de produtos, como no Conta Azul: Simples, Com variação (quantas ativas),
 * Variação (de qual produto) ou Kit de produtos.
 */
interface ProdutoDaLista { produtoPaiId?: string | null; produtoPai?: { nome: string } | null; variacaoAtributos?: unknown; kit?: unknown; _count?: { variacoes?: number } }

export function FormatoDoProduto({ produto: item }: { produto: Record<string, unknown> }) {
  const produto = item as ProdutoDaLista;
  if (produto.produtoPaiId) {
    return <span className="text-ink-muted" title={produto.produtoPai?.nome ? `Variação de ${produto.produtoPai.nome}` : undefined} data-formato="variacao">Variação</span>;
  }
  const formato = formatoDoProduto(produto);
  if (formato === "KIT") return <span className="text-ink" data-formato="kit">{LABEL_FORMATO.KIT}</span>;
  if (formato === "COM_VARIACAO") return <span className="text-ink" data-formato="com-variacao">Com variação ({produto._count?.variacoes ?? 0})</span>;
  return <span className="text-ink-muted" data-formato="simples">Simples</span>;
}

const RESUMO: Record<FormatoProduto, string> = {
  SIMPLES: "Um item, com código, preço e estoque próprios.",
  COM_VARIACAO: "Cor, capacidade ou tamanho: cada combinação com o próprio estoque.",
  KIT: "Conjunto de produtos vendido junto. O estoque é o dos itens.",
};
/** O formato que o formulário está preenchendo: o do produto gravado ou o escolhido no novo */
export const formatoDoForm = (valores: Record<string, string>, item: Record<string, unknown> | null): FormatoProduto =>
  item ? formatoDoProduto(item) : (FORMATOS_PRODUTO.find((f) => f === valores.formato) ?? "SIMPLES");
/** O que só vale em cada formato: sai do formulário ao trocar, para não ir junto na gravação */
const SO_DO_FORMATO: Record<FormatoProduto, string[]> = { SIMPLES: ["quantidadeInicial", "custoInicial"], COM_VARIACAO: ["variacoes"], KIT: ["itensKit", "comprimentoPadrao", "valorMetroAdicional"] };

/** A primeira seção do cadastro: o Formato (cartões no novo; texto no gravado) e os campos de sempre */
export function InformacoesDoProdutoSecao(props: GrupoFormProps) {
  const { item, valores, mudar } = props;
  const formato = formatoDoForm(valores, item);
  const escolher = (f: FormatoProduto) => {
    if (f === formato) return;
    for (const k of SO_DO_FORMATO[formato]) if (valores[k]) mudar(k, "");
    mudar("formato", f);
  };
  return (
    <div className="space-y-4">
      {item ? (
        <p className="text-sm text-ink-muted" data-formato-gravado={formato}>Formato: <strong className="font-medium text-ink">{item.produtoPaiId ? "Variação" : LABEL_FORMATO[formato]}</strong></p>
      ) : (
        <div role="radiogroup" aria-label="Formato" className="grid grid-cols-1 sm:grid-cols-3 gap-3" data-formato-produto>
          {FORMATOS_PRODUTO.map((f) => (
            <button key={f} type="button" role="radio" aria-checked={f === formato} onClick={() => escolher(f)} data-escolher-formato={f}
              className={cn("text-left rounded-lg border px-3 py-2.5 focus:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/20",
                f === formato ? "border-primary-500 bg-primary-50" : "border-surface-border bg-white hover:bg-surface-page")}>
              <span className="block text-sm font-semibold text-ink">{LABEL_FORMATO[f]}</span>
              <span className="block text-xs text-ink-muted mt-0.5">{RESUMO[f]}</span>
            </button>
          ))}
        </div>
      )}
      <GrupoDuasColunas {...props} />
    </div>
  );
}
