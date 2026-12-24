"use client";

import { cn } from "@/lib/utils";

type Tom = "verde" | "vermelho" | "azul";
const COR: Record<Tom, string> = { verde: "text-ok-texto", vermelho: "text-atrasado", azul: "text-acento" };
const BARRA: Record<Tom, string> = { verde: "border-t-ok-texto", vermelho: "border-t-atrasado", azul: "border-t-acento" };

/**
 * As abas em blocos da mesma largura, coladas na tabela, com a barra em cima da ativa: a receita e a despesa das
 * categorias, e Ativos / Inativos / Todos dos centros de custo (com o número grande), como no Conta Azul. Quem usa põe
 * a tabela logo abaixo, sem espaço. `numero` null = ainda carregando.
 */
export function AbasEmBloco<T extends string>({ abas, valor, onChange, rotulo, className }: {
  abas: readonly { id: T; label: string; numero?: number | null; tom?: Tom }[];
  valor: T;
  onChange: (aba: T) => void;
  rotulo: string;
  className?: string;
}) {
  return (
    <div role="tablist" aria-label={rotulo} data-abas-em-bloco className={cn("grid border-x border-b border-surface-border", className)} style={{ gridTemplateColumns: `repeat(${abas.length}, minmax(0, 1fr))` }}>
      {abas.map((a) => {
        const ativa = a.id === valor;
        return (
          <button
            key={a.id} type="button" role="tab" aria-selected={ativa} data-aba={a.id} onClick={() => onChange(a.id)}
            className={cn("min-w-0 border-t-2 border-l border-l-surface-border first:border-l-0 px-2 py-2.5 text-center text-xs transition-colors",
              "focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-acento",
              ativa ? cn(BARRA[a.tom ?? "azul"], "bg-white font-semibold text-ink") : "border-t-surface-border bg-white text-ink-muted hover:bg-surface-alt hover:text-ink")}
          >
            <span className="block">{a.label}</span>
            {a.numero !== undefined && (
              <span className={cn("block text-lg font-semibold leading-6 tabular-nums", COR[a.tom ?? "azul"])} data-aba-contagem>{a.numero === null ? "…" : a.numero.toLocaleString("pt-BR")}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
