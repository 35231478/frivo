"use client";

import { useEffect, useRef, useState } from "react";
import type { TipoDesconto } from "@prisma/client";
import { cn } from "@/lib/utils";
import { numeroDigitado } from "@/lib/forms/erros";
import type { Desconto } from "@/lib/orcamentos/desconto-unico";

/** O número do desconto como se escreve: 1.250,50 em R$; no percentual, só as casas que tem (12,5) */
export const textoDesconto = (v: number, tipo: TipoDesconto = "VALOR") =>
  (!v ? "" : v.toLocaleString("pt-BR", tipo === "PERCENTUAL" ? { maximumFractionDigits: 2 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

/** R$ ou %, e o número: o desconto da venda (totais-bloco) e o de cada pavimento (pavimentos) */
export function EntradaDesconto({ valor: estado, onChange, rotulo = "Desconto" }: { valor: Desconto; onChange: (d: Desconto) => void; rotulo?: string }) {
  const [texto, setTexto] = useState(textoDesconto(estado.valor, estado.tipo));
  const focado = useRef(false);
  useEffect(() => { if (!focado.current) setTexto(textoDesconto(estado.valor, estado.tipo)); }, [estado.valor, estado.tipo]);
  return (
    <div className="flex">
      <div className="flex shrink-0 overflow-hidden rounded-l-lg border border-r-0 border-surface-border bg-white" role="group" aria-label={`Tipo: ${rotulo}`}>
        {(["VALOR", "PERCENTUAL"] as TipoDesconto[]).map((tipo) => (
          <button key={tipo} type="button" aria-pressed={estado.tipo === tipo} onClick={() => onChange({ ...estado, tipo })} data-desconto-tipo={tipo}
            className={cn("w-10 text-xs font-semibold transition-colors max-sm:min-w-11", tipo === "PERCENTUAL" && "border-l border-surface-border",
              estado.tipo === tipo ? "bg-acento text-white" : "text-ink-muted hover:bg-surface-alt")}>
            {tipo === "VALOR" ? "R$" : "%"}
          </button>
        ))}
      </div>
      <input
        type="text"
        inputMode="decimal"
        value={texto}
        placeholder={estado.tipo === "PERCENTUAL" ? "0" : "0,00"}
        aria-label={rotulo}
        onFocus={() => { focado.current = true; }}
        onBlur={() => { focado.current = false; setTexto(textoDesconto(estado.valor, estado.tipo)); }}
        onChange={(e) => {
          const v = e.target.value.replace(/[^\d.,]/g, "");
          setTexto(v);
          onChange({ ...estado, valor: Math.max(0, numeroDigitado(v) ?? 0) });
        }}
        data-desconto-valor
        className="h-11 sm:h-10 w-full min-w-0 rounded-r-lg border border-surface-border bg-white px-3 text-right text-sm text-ink tabular-nums focus:outline-none focus:border-acento focus:ring-4 focus:ring-acento/15"
      />
    </div>
  );
}
