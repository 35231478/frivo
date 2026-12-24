"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Os filtros de um relatório recolhidos em "Mais filtros" no celular, como na DRE: em cima ficam o período e as ações, e o
 * número no botão diz quantos dos recolhidos estão em uso. No computador nada muda: o botão some e os campos seguem
 * no lugar. `campos` embrulha os campos da barra; `pilulas`, a faixa de pílulas embaixo dela.
 */
export function useMaisFiltrosCelular(emUso: number) {
  const [aberto, setAberto] = useState(false);
  const recolhido = { "data-filtros-recolhidos": aberto ? "abertos" : "fechados" };
  const botao: ReactNode = (
    <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} data-mais-filtros-celular
      className="md:hidden inline-flex items-center gap-1.5 min-h-11 px-3 rounded-lg border border-surface-border bg-white text-sm font-semibold text-ink print:hidden">
      Mais filtros
      {emUso > 0 && <span className="min-w-5 h-5 px-1.5 inline-flex items-center justify-center rounded-full bg-acento text-white text-xs tabular-nums" aria-label={`${emUso} em uso`} data-filtros-em-uso>{emUso}</span>}
      <ChevronDown className={cn("w-4 h-4", aberto && "rotate-180")} aria-hidden />
    </button>
  );
  return {
    botao,
    campos: { ...recolhido, className: cn("contents", !aberto && "max-md:hidden") },
    pilulas: { ...recolhido, className: cn(!aberto && "max-md:hidden") },
  };
}

/** Quantas pílulas estão com escolha */
export const pilulasEmUso = (filtros: readonly { marcados?: unknown }[]) => filtros.filter((f) => f.marcados).length;
