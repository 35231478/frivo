"use client";

import { useSearchParams } from "next/navigation";
import { useListaUrl } from "@/components/listagem/lista-url";
import { cn } from "@/lib/utils";

const OPCOES = [["", "Todos"], ["VENDA", "Vendas"], ["ORCAMENTO", "Orçamentos"]] as const;

/** Todos, Vendas e Orçamentos à vista, como no Conta Azul (o parâmetro ?negociacao= da lista) */
export function SeletorNegociacao() {
  const { navegar } = useListaUrl();
  const atual = useSearchParams().get("negociacao") ?? "";
  return (
    <div className="flex flex-col gap-1 print:hidden">
    <span className="max-sm:hidden text-xs font-medium text-ink-muted" aria-hidden>Tipo de negociação</span>
    <div role="group" aria-label="Tipo de negociação" className="flex sm:inline-flex h-9 shrink-0 rounded-lg border border-surface-border bg-white p-0.5" data-seletor-negociacao>
      {OPCOES.map(([valor, rotulo]) => (
        <button key={rotulo} type="button" aria-pressed={atual === valor} onClick={() => navegar({ negociacao: valor || null })} data-negociacao={valor || "TODOS"}
          className={cn("flex-1 rounded-md px-3 text-sm font-semibold", atual === valor ? "bg-primary-500 text-white" : "text-ink-muted hover:text-ink")}>
          {rotulo}
        </button>
      ))}
    </div>
    </div>
  );
}
