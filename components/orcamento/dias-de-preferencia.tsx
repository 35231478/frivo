"use client";

import { useState } from "react";
import { CalendarPlus } from "lucide-react";
import { InputData } from "@/components/ui/input-data";
import { MAX_DIAS, PERIODOS, type DiasDoCliente } from "@/lib/orcamentos/dias-do-cliente";
import { cn } from "@/lib/utils";

/** Na aprovação pelo link: até três dias e o período em que o cliente prefere o serviço. Opcional; a empresa confirma a data */
export function DiasDePreferencia({ valor, onChange, desligado, daEquipe }: {
  valor: DiasDoCliente; onChange: (v: DiasDoCliente) => void; desligado?: boolean;
  /** Preenchido pela equipe (a resposta por telefone): sem a nota ao cliente */
  daEquipe?: boolean;
}) {
  const [campos, setCampos] = useState(1);
  const dias = Array.from({ length: campos }, (_, i) => valor.dias[i] ?? "");
  return (
    <fieldset disabled={desligado} data-dias-de-preferencia>
      <legend className="text-sm font-semibold text-ink">Dias de preferência <span className="font-normal text-ink-muted">(opcional)</span></legend>
      <div className="mt-1 grid grid-cols-1 gap-2 sm:grid-cols-3">
        {dias.map((d, i) => (
          <InputData key={i} value={d} onChange={(iso) => onChange({ ...valor, dias: dias.map((x, j) => (j === i ? iso : x)) })} aria-label={`Dia de preferência ${i + 1}`} disabled={desligado} />
        ))}
        {campos < MAX_DIAS && (
          <button type="button" onClick={() => setCampos(campos + 1)} className="inline-flex min-h-[44px] items-center gap-1.5 justify-self-start text-sm font-medium text-acento hover:underline" data-outro-dia>
            <CalendarPlus className="h-4 w-4" aria-hidden /> Outro dia
          </button>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Período">
        {PERIODOS.map((p) => {
          const marcado = valor.periodo === p.id;
          return (
            <button key={p.id} type="button" aria-pressed={marcado} onClick={() => onChange({ ...valor, periodo: marcado ? null : p.id })} data-periodo={p.id}
              className={cn("min-h-[44px] rounded-full border px-4 text-sm transition-colors", marcado ? "border-acento bg-acento-claro font-semibold text-acento" : "border-surface-border text-ink-muted hover:border-acento hover:text-acento")}>
              {p.rotulo}
            </button>
          );
        })}
      </div>
      {!daEquipe && <p className="mt-1 text-xs text-ink-subtle">A empresa confirma a data.</p>}
    </fieldset>
  );
}
