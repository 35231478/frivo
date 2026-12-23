"use client";

import { useSearchParams } from "next/navigation";
import { useListaUrl } from "@/components/listagem/lista-url";
import { cn } from "@/lib/utils";

const OPCOES = [["", "Todos"], ["VENDA", "Vendas"], ["ORCAMENTO", "Orçamentos"]] as const;

/** Todos, Vendas e Orçamentos à vista, como no Conta Azul (o parâmetro ?negociacao= da lista) */
export function SeletorNegociacao({ className }: { className?: string }) {
  const { navegar } = useListaUrl();
  const atual = useSearchParams().get("negociacao") ?? "";
  return (
    <div role="group" aria-label="Tipo de negociação" className={cn("inline-flex h-8 shrink-0 rounded-lg border border-surface-border bg-white p-0.5 print:hidden", className)} data-seletor-negociacao>
      {OPCOES.map(([valor, rotulo]) => (
        <button key={rotulo} type="button" aria-pressed={atual === valor} onClick={() => navegar({ negociacao: valor || null })} data-negociacao={valor || "TODOS"}
          className={cn("rounded-md px-3 text-xs font-semibold", atual === valor ? "bg-primary-500 text-white" : "text-ink-muted hover:text-ink")}>
          {rotulo}
        </button>
      ))}
    </div>
  );
}
