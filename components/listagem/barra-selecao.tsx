"use client";

import type { ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/** "0 registros selecionados": o lugar e o texto do Conta Azul, com o plural certo */
export const rotuloSelecionados = (n: number) => `${n.toLocaleString("pt-BR")} ${n === 1 ? "registro selecionado" : "registros selecionados"}`;

/**
 * A barra da seleção no topo da tabela, sempre à vista no computador (docs/financeiro/auditoria-padrao-ca.md, G5): a
 * contagem e as ações, apagadas sem seleção. No celular quem usa mostra só com algo marcado.
 */
export function BarraSelecao({ n, onLimpar, children, celular }: { n: number; onLimpar: () => void; children?: ReactNode; celular?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm print:hidden" {...(celular ? { "data-barra-selecao-celular": "" } : { "data-barra-selecao": "" })}>
      <span className="text-ink whitespace-nowrap tabular-nums" data-barra-contagem>{rotuloSelecionados(n)}</span>
      {children}
      {n > 0 && (
        <button type="button" onClick={onLimpar} className="inline-flex items-center gap-1 text-ink-muted hover:text-ink" data-limpar-escolha>
          <X className="w-3.5 h-3.5" aria-hidden /> Limpar
        </button>
      )}
    </div>
  );
}

/** Uma ação da barra: texto em destaque; sem o que fazer, apagada com o motivo */
export function AcaoSelecao({ onClick, motivo, perigo, children, ...resto }: {
  onClick: () => void; motivo?: string | null; perigo?: boolean; children: ReactNode;
} & Record<`data-${string}`, string | undefined>) {
  return (
    <button type="button" onClick={onClick} disabled={!!motivo} title={motivo ?? undefined} {...resto}
      className={cn("font-semibold whitespace-nowrap hover:underline disabled:text-ink-subtle disabled:no-underline disabled:cursor-not-allowed",
        perigo ? "text-atrasado-texto" : "text-acento")}>
      {children}
    </button>
  );
}
