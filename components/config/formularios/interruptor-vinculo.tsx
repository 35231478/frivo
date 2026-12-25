"use client";

import { cn } from "@/lib/utils";

/** Interruptor sem rótulo visível (a coluna da tabela já diz o que é) */
export function Interruptor({ checked, disabled, onChange, rotulo, dado }: { checked: boolean; disabled: boolean; onChange: (v: boolean) => void; rotulo: string; dado: string }) {
  return (
    <label className={cn("inline-flex items-center cursor-pointer select-none", disabled && "opacity-50 cursor-not-allowed")}>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} aria-label={rotulo} data-flag-vinculo={dado} className="peer sr-only" />
      <span aria-hidden className="relative w-8 h-[18px] rounded-full bg-surface-border transition-colors peer-checked:bg-acento peer-focus-visible:ring-2 peer-focus-visible:ring-acento/40 after:absolute after:top-[2px] after:left-[2px] after:w-[14px] after:h-[14px] after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-[14px]" />
    </label>
  );
}
