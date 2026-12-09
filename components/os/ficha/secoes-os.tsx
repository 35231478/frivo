"use client";

/**
 * FICHA DA OS, parte 3 — as SEÇÕES RECOLHIDAS no lugar das abas. Cada uma é uma linha (título, o resumo de
 * uma linha e, se houver, o ponto de pendência); um clique abre o conteúdo embaixo, sem sair da tela. Várias
 * podem ficar abertas. O conteúdo só é montado quando a seção abre (como a aba fazia: nada carrega à toa).
 */
import { forwardRef, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { TITULO_SECAO, type SecaoOs } from "@/lib/os/abas";
import type { ResumoDaSecao } from "@/lib/os/ficha/secoes";

export const SecaoOsRecolhida = forwardRef<HTMLElement, {
  id: SecaoOs;
  resumo: ResumoDaSecao;
  aberta: boolean;
  onAlternar: () => void;
  children: ReactNode;
}>(function SecaoOsRecolhida({ id, resumo, aberta, onAlternar, children }, ref) {
  const corpo = `secao-os-${id}`;
  return (
    <section ref={ref} tabIndex={-1} data-secao-os={id} data-aberta={aberta ? "" : undefined}
      className="bg-white rounded-card border border-surface-border shadow-card min-w-0 scroll-mt-4 focus:outline-none">
      <h2 className="m-0">
        <button type="button" onClick={onAlternar} aria-expanded={aberta} aria-controls={corpo} data-abrir-secao={id}
          className="w-full flex items-center gap-3 px-4 sm:px-5 py-3.5 text-left rounded-card focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-acento">
          <span className="min-w-0 flex-1 flex flex-col sm:flex-row sm:items-baseline sm:gap-3">
            <span className="text-sm font-semibold text-ink">{TITULO_SECAO[id]}</span>
            <span className="text-xs text-ink-muted truncate" data-resumo-secao>{resumo.texto}</span>
          </span>
          {resumo.alerta && (
            <span className="shrink-0 inline-flex items-center gap-1 text-xs font-semibold text-atencao-texto" data-alerta-secao>
              <span className="w-2 h-2 rounded-full bg-atencao" aria-hidden="true" /> Pendente
            </span>
          )}
          <ChevronDown className={cn("w-4 h-4 text-ink-muted shrink-0 transition-transform", aberta && "rotate-180")} aria-hidden="true" />
        </button>
      </h2>
      {aberta && (
        <div id={corpo} className="px-4 pb-5 sm:px-5 sm:pb-6 pt-1 border-t border-surface-linha" data-corpo-secao={id}>
          <div className="pt-4">{children}</div>
        </div>
      )}
    </section>
  );
});
