"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { PmocCronograma } from "@/components/pmoc/pmoc-cronograma";

/** Rede de lojas (mais de 3 planos no contrato): uma linha por plano; o cronograma só é buscado quando a linha abre */
export function CronogramaRecolhido({ id, nome, dataExpiracao, children }: { id: string; nome: string; dataExpiracao: string; /** O "Editar no plano" */ children: ReactNode }) {
  const [aberto, setAberto] = useState(false);
  return (
    <section className="rounded-card border border-surface-border bg-white" data-cronograma-plano={id} data-recolhido={!aberto || undefined}>
      <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} className="w-full flex items-center gap-3 px-4 py-3 min-h-[48px] text-left hover:bg-surface-page rounded-card" data-abrir-cronograma>
        <span className="min-w-0 flex-1 text-sm font-semibold text-ink break-words">{nome}</span>
        <ChevronDown className={`w-4 h-4 text-ink-subtle shrink-0 transition-transform ${aberto ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {aberto && (
        <div className="px-4 pb-4 space-y-3">
          <div className="flex justify-end">{children}</div>
          <PmocCronograma pmocId={id} dataExpiracao={dataExpiracao} somenteLeitura />
        </div>
      )}
    </section>
  );
}
