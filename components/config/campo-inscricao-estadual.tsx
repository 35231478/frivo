"use client";

import { useRef } from "react";
import { Input } from "@/components/ui/input";
import { IE_ISENTA, ieIsenta } from "@/lib/empresa/inscricao-estadual";

/** A inscrição estadual com a caixa "Isenta" (como no Conta Azul); desmarcar devolve o número que estava digitado */
export function CampoInscricaoEstadual({ id, value, onChange }: { /** Vem do FormField: liga o rótulo ao campo */ id?: string; value: string; onChange: (v: string) => void }) {
  const isenta = ieIsenta(value);
  const numero = useRef(isenta ? "" : value);
  if (!isenta) numero.current = value;
  return (
    <div className="space-y-2">
      <Input id={id} value={isenta ? "" : value} onChange={(e) => onChange(e.target.value)} disabled={isenta} maxLength={30} placeholder={isenta ? IE_ISENTA : "Ex.: 123.456.789.110"} />
      <label className="flex items-center gap-2 text-sm text-ink w-fit">
        <input type="checkbox" checked={isenta} onChange={(e) => onChange(e.target.checked ? IE_ISENTA : numero.current)}
          className="w-4 h-4 rounded border-surface-border accent-primary-600" data-ie-isenta />
        Isenta de inscrição estadual
      </label>
    </div>
  );
}
