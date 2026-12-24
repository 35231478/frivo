import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * O desenho de cada quadro das faixas de totais (`FaixaResumo` e `FaixaQuantidade`), como no Conta Azul: o rótulo e o valor
 * centralizados. O quadro marcado ganha só uma barra em cima, na cor do valor; o fundo não muda.
 */
export const classeQuadro = (comAcao: boolean) =>
  cn("relative block w-full h-full text-center px-3 pt-2.5 pb-2 transition-colors", comAcao && "hover:bg-surface-alt focus-visible:outline-2 focus-visible:outline-primary-500");

export function CorpoQuadro({ rotulo, valor, cor, marcado, comDica }: { rotulo: ReactNode; valor: ReactNode; cor: string; marcado: boolean; comDica: boolean }) {
  return (
    <>
      {marcado && <span aria-hidden className={cn("absolute inset-x-0 top-0 h-[3px] bg-current", cor)} data-quadro-marcado />}
      {/* O rótulo quebra linha em vez de sair com reticências (zoom de 125%: "Total do período (…"). Com ⓘ, o espaço dele
          vale dos dois lados, para o texto continuar no meio */}
      <span className={cn("block text-xs text-ink-muted leading-tight [overflow-wrap:anywhere]", comDica && "px-4")} data-card-rotulo>{rotulo}</span>
      <span className={cn("block font-display text-base font-bold tabular-nums leading-tight mt-0.5", cor)} data-card-valor>{valor}</span>
    </>
  );
}
