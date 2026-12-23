"use client";

import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Dica } from "@/components/ui/dica";
import { FormSection } from "@/components/ui/form-field";
import { IndicadorErroAba } from "@/components/ui/formulario-erros";
import { cn } from "@/lib/utils";

/**
 * Um bloco do cadastro de cliente e fornecedor. No formulário (novo e editar, 23/12), uma página só com seções que recolhem,
 * como no Conta Azul: o conteúdo recolhido continua montado (o que foi digitado fica e o erro abre a seção). Na ficha em
 * consulta, o mesmo bloco é uma aba.
 */
export function SecaoCadastro({ id, titulo, icone, dica, selo, resumo, consulta, aberta, aoAlternar, erros, children }: {
  id: string; titulo: string; icone?: ReactNode; dica?: ReactNode;
  /** Quantos itens (contatos, locais, anexos); zero não aparece */
  selo?: number;
  /** O que a seção recolhida já tem, à direita do título */
  resumo?: string;
  consulta: boolean; aberta: boolean; aoAlternar: () => void; erros: number;
  children: ReactNode;
}) {
  if (consulta) {
    return (
      <div className={cn("space-y-8", !aberta && "hidden")} data-aba-painel={id}>
        <FormSection title={titulo} icon={icone} dica={dica}>{children}</FormSection>
      </div>
    );
  }
  const idPainel = `secao-${id}`;
  return (
    <section className="rounded-card border border-surface-border bg-white shadow-card scroll-mt-4" data-secao-cadastro={id}>
      <div className="flex items-center gap-1 px-4 sm:px-6">
        <h3 className="min-w-0">
          <button type="button" onClick={aoAlternar} aria-expanded={aberta} aria-controls={idPainel} data-secao-recolhe data-aba={id}
            className="min-w-0 flex items-center gap-2 min-h-[48px] text-left text-sm font-semibold text-ink">
            <span className="text-acento shrink-0">{icone}</span>
            <span>{titulo}</span>
            {!!selo && <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-surface-linha text-ink-muted tabular-nums" data-selo-aba={id}>{selo}</span>}
            <IndicadorErroAba n={erros} />
          </button>
        </h3>
        {dica && <Dica texto={dica} rotulo={titulo} />}
        {/* O resto da faixa também abre e fecha, no mouse e no toque; o teclado e o leitor de tela usam o título */}
        <button type="button" onClick={aoAlternar} tabIndex={-1} aria-hidden data-faixa-secao={id} className="flex-1 min-w-0 flex items-center justify-end gap-3 min-h-[48px]">
          {!aberta && resumo && <span className="min-w-0 truncate text-xs font-normal text-ink-muted" data-resumo-secao>{resumo}</span>}
          <ChevronDown className={cn("w-4 h-4 shrink-0 text-ink-muted transition-transform", aberta && "rotate-180")} />
        </button>
      </div>
      <div id={idPainel} className={cn("space-y-4 border-t border-surface-border px-4 py-4 sm:px-6 sm:py-5", !aberta && "hidden")} data-aba-painel={id}>{children}</div>
    </section>
  );
}
