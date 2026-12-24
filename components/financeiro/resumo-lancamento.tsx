import type { ReactNode } from "react";
import { Repeat } from "lucide-react";
import { cn } from "@/lib/utils";
import { CategoriaBadge } from "@/components/financeiro/categoria-badge";
import { categoriaDaConta, type CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";

/**
 * A célula "Resumo do lançamento" (docs/fluxo-extrato/proposta.md, Parte 2), comum ao extrato e às listas de receber e
 * pagar, como no Conta Azul: em cima a descrição ("2/3 - descrição" na parcela); embaixo a categoria em etiqueta e o
 * cliente ou fornecedor. Passar o mouse mostra os três inteiros. `extra` vai no fim da segunda linha (a origem do
 * Frivo, quando a tela quiser). `etiqueta` vai no lugar da categoria (a transferência: "Transferência de Saída").
 */
export function ResumoLancamento({ descricao, parcela, conta, categorias, nome, etiqueta, extra, repete, className }: {
  descricao: string;
  /** "2/3" (null = sem parcela) */
  parcela?: string | null;
  /** A categoria da conta (id; nas antigas, o nome em texto) */
  conta: { categoriaId?: string | null; categoria?: string | null };
  categorias: readonly CategoriaFinanceiraOpcao[];
  /** Cliente (receita) ou fornecedor (despesa); na transferência, a outra conta */
  nome?: string | null;
  /** No lugar da etiqueta da categoria (texto) */
  etiqueta?: string | null;
  extra?: ReactNode;
  /** O lançamento se repete: o ícone antes da descrição, como nas listas de receber e pagar */
  repete?: boolean;
  className?: string;
}) {
  const titulo = parcela ? `${parcela} - ${descricao}` : descricao;
  const categoria = categoriaDaConta(conta, categorias);
  const dica = [titulo, etiqueta ?? categoria?.nome, nome].filter(Boolean).join("\n");
  return (
    <div className={cn("min-w-0", className)} title={dica} data-resumo-lancamento>
      {/* No cartão do celular (até md) o texto quebra a linha: não há mouse para ler o resto na dica */}
      <p className="md:truncate text-ink max-md:break-words">
        {repete && <Repeat className="inline w-3 h-3 mr-1 align-[-1px] text-ink-muted" aria-label="Lançamento que se repete" data-repeticao />}{titulo}
      </p>
      {(etiqueta || categoria || nome || extra) && (
        <div className="flex items-center gap-1.5 min-w-0 mt-0.5 text-[11px] max-md:flex-wrap">
          {etiqueta && <span className="shrink-0 px-1.5 py-px rounded bg-surface-alt text-ink-muted font-medium" data-etiqueta>{etiqueta}</span>}
          {!etiqueta && categoria && <span className="shrink-0 max-w-full md:max-w-[45%]"><CategoriaBadge conta={conta} categorias={categorias} linhaUnica /></span>}
          {nome && <span className="min-w-0 md:truncate text-ink-muted">{nome}</span>}
          {extra}
        </div>
      )}
    </div>
  );
}
