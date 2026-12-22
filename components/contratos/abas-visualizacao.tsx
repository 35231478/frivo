"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useFaixaDeAbas } from "@/components/ui/aba-ativa-visivel";

export interface AbaVisualizacao { id: string; label: string; icone?: ReactNode; badge?: number; conteudo: ReactNode }

/**
 * As abas da VISUALIZAÇÃO do contrato (o desenho das abas da ficha do cliente). Todos os painéis saem do servidor
 * já prontos; a aba só mostra um e esconde os outros (`hidden`). `inicial` vem da URL (?aba=), ex.: o atalho
 * "Planos de manutenção" do relatório.
 */
export function AbasVisualizacao({ abas, inicial }: { abas: AbaVisualizacao[]; inicial?: string | null }) {
  const [aba, setAba] = useState(() => (abas.some((a) => a.id === inicial) ? inicial! : abas[0]?.id));
  const faixa = useFaixaDeAbas<HTMLElement>(aba ?? "");
  return (
    <div className="bg-white rounded-card shadow-card border border-surface-border overflow-hidden">
      {/* No celular as abas rolam de lado (uma linha) */}
      <nav ref={faixa} className="flex gap-1 px-3 sm:px-4 pt-3 border-b border-surface-border overflow-x-auto" role="tablist" data-abas-visualizacao-contrato>
        {abas.map((t) => {
          const ativa = aba === t.id;
          return (
            <button
              key={t.id} type="button" role="tab" aria-selected={ativa} onClick={() => setAba(t.id)} data-aba-visualizacao={t.id}
              className={cn(
                "flex items-center gap-2 px-3.5 min-h-[44px] text-sm font-medium whitespace-nowrap border-b-2 -mb-px transition-colors",
                ativa ? "border-acento text-acento" : "border-transparent text-ink-muted hover:text-ink",
              )}
            >
              {t.icone}
              {t.label}
              {t.badge != null && t.badge > 0 && (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-surface-alt text-ink-muted">{t.badge}</span>
              )}
            </button>
          );
        })}
      </nav>
      <div className="p-4 sm:p-6 lg:p-8">
        {abas.map((t) => (
          <div key={t.id} role="tabpanel" hidden={aba !== t.id} className={cn("space-y-8", aba !== t.id && "hidden")} data-painel-visualizacao={t.id}>
            {t.conteudo}
          </div>
        ))}
      </div>
    </div>
  );
}
