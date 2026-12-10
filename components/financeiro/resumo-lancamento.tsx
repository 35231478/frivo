import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { CategoriaBadge } from "@/components/financeiro/categoria-badge";
import { categoriaDaConta, type CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";

/**
 * A célula "Resumo do lançamento" (docs/fluxo-extrato/proposta.md, Parte 2), comum ao extrato e às listas de receber e
 * pagar, como no Conta Azul: em cima a descrição ("2/3 - descrição" na parcela); embaixo a categoria em etiqueta e o
 * cliente ou fornecedor. Passar o mouse mostra os três inteiros. `extra` vai no fim da segunda linha (a origem do
 * Frivo, quando a tela quiser).
 */
export function ResumoLancamento({ descricao, parcela, conta, categorias, nome, extra, className }: {
  descricao: string;
  /** "2/3" (null = sem parcela) */
  parcela?: string | null;
  /** A categoria da conta (id; nas antigas, o nome em texto) */
  conta: { categoriaId?: string | null; categoria?: string | null };
  categorias: readonly CategoriaFinanceiraOpcao[];
  /** Cliente (receita) ou fornecedor (despesa) */
  nome?: string | null;
  extra?: ReactNode;
  className?: string;
}) {
  const titulo = parcela ? `${parcela} - ${descricao}` : descricao;
  const categoria = categoriaDaConta(conta, categorias);
  const dica = [titulo, categoria?.nome, nome].filter(Boolean).join("\n");
  return (
    <div className={cn("min-w-0", className)} title={dica} data-resumo-lancamento>
      <p className="truncate text-ink">{titulo}</p>
      {(categoria || nome || extra) && (
        <div className="flex items-center gap-1.5 min-w-0 mt-0.5 text-[11px]">
          {categoria && <span className="shrink-0 max-w-[45%]"><CategoriaBadge conta={conta} categorias={categorias} linhaUnica /></span>}
          {nome && <span className="min-w-0 truncate text-ink-muted">{nome}</span>}
          {extra}
        </div>
      )}
    </div>
  );
}
