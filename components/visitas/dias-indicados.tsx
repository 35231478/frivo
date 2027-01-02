"use client";

import { cn } from "@/lib/utils";
import { textoDosDias } from "@/lib/orcamentos/dias-do-cliente";

/** Os dias que o cliente pediu na confirmação da visita, um toque cada, e o período. Quem remarca é a equipe */
export function DiasIndicados({ dias, periodo, escolhido, onEscolher }: { dias: string[]; periodo?: string | null; escolhido: string; onEscolher: (dia: string) => void }) {
  const quando = textoDosDias({ periodoIndicado: periodo });
  if (!dias.length && !quando) return null;
  return (
    <div className="text-xs text-ink-muted" data-dias-para-remarcar>
      <p>Indicado pelo cliente{quando ? `: ${quando.toLowerCase()}` : ""}</p>
      {dias.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-1.5">
          {dias.map((d) => (
            <button key={d} type="button" onClick={() => onEscolher(d)} aria-pressed={escolhido === d} data-dia-indicado={d}
              className={cn("rounded-full border px-3 py-1 max-lg:min-h-11 tabular-nums transition-colors", escolhido === d ? "border-acento bg-acento-claro font-semibold text-acento" : "border-surface-border bg-white text-ink hover:border-acento")}>
              {textoDosDias({ diasIndicados: [d] })}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
