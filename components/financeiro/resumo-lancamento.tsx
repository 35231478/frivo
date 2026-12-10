import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { CategoriaBadge } from "@/components/financeiro/categoria-badge";
import type { CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";

/**
 * A célula "Resumo do lançamento" (docs/fluxo-extrato/proposta.md, Parte 2), comum ao extrato e às listas de receber e
 * pagar: em cima "número - descrição"; embaixo a categoria e o centro de custo em etiquetas, o cliente ou fornecedor e,
 * no fim, a origem do Frivo (quando a tela passa).
 */
export function ResumoLancamento({ numero, descricao, conta, categorias, centro, nome, origem, className }: {
  numero: string;
  descricao: string;
  /** A categoria da conta (id; nas antigas, o nome em texto) */
  conta: { categoriaId?: string | null; categoria?: string | null };
  categorias: readonly CategoriaFinanceiraOpcao[];
  /** O nome do centro de custo (null = sem) */
  centro?: string | null;
  /** Cliente (receita) ou fornecedor (despesa) */
  nome?: string | null;
  origem?: ReactNode;
  className?: string;
}) {
  const titulo = numero ? `${numero} - ${descricao}` : descricao;
  const temCategoria = !!(conta.categoriaId || conta.categoria);
  return (
    <div className={cn("min-w-0", className)} data-resumo-lancamento>
      <p className="truncate text-ink" title={titulo}>{titulo}</p>
      {(temCategoria || centro || nome || origem) && (
        <div className="flex items-center gap-1.5 min-w-0 mt-0.5 text-[11px]">
          {temCategoria && <span className="shrink-0 max-w-[40%]"><CategoriaBadge conta={conta} categorias={categorias} linhaUnica /></span>}
          {centro && <span className="shrink-0 max-w-[30%] truncate px-2 py-0.5 rounded-full bg-surface-alt text-ink-muted" title={centro} data-centro-custo>{centro}</span>}
          {nome && <span className="min-w-0 truncate text-ink-muted" title={nome}>{nome}</span>}
          {origem}
        </div>
      )}
    </div>
  );
}
