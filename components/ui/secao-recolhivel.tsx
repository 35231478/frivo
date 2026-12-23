import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { Dica } from "@/components/ui/dica";

/**
 * Seção de formulário que abre e fecha pelo título, como no Conta Azul. É um <details>: o conteúdo fechado continua no
 * formulário (nada se perde) e o erro num campo escondido abre a seção sozinho (components/ui/formulario-erros).
 */
export function SecaoRecolhivel({ titulo, dica, acoes, children, fechada = false, className }: {
  titulo: ReactNode; dica?: string; acoes?: ReactNode; children: ReactNode; fechada?: boolean; className?: string;
}) {
  return (
    <details open={!fechada} className={cn("group/secao", className)} data-secao-formulario={typeof titulo === "string" ? titulo : ""}>
      <summary className="flex items-center gap-1.5 min-h-[36px] mb-3 border-b border-surface-border cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">{titulo}</h4>
        {dica && <Dica texto={dica} rotulo={typeof titulo === "string" ? titulo : undefined} />}
        <ChevronDown className="w-4 h-4 ml-auto text-ink-subtle transition-transform group-open/secao:rotate-180" aria-hidden />
      </summary>
      {acoes && <div className="flex justify-end mb-2">{acoes}</div>}
      {children}
    </details>
  );
}
