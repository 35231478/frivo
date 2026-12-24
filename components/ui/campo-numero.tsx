"use client";

import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";

/** O texto que a nota fiscal aceita no lugar do número */
export const SEM_NUMERO = "S/N";
export const ehSemNumero = (v: string | null | undefined) => /^\s*(s\s*\/?\s*n\s*[ºo°.]?|sem n[uú]mero)\s*$/i.test(v ?? "");

/** O número do endereço, com "Sem número" ao lado: grava S/N, que a nota fiscal exige quando não há número */
export function CampoNumero({ valor, onValor, nome }: { valor: string; onValor: (v: string) => void; nome?: string }) {
  const sem = ehSemNumero(valor);
  return (
    <FormField label="Número" name={nome}>
      <div className="flex items-center gap-3">
        <Input name={nome} value={valor} onChange={(e) => onValor(e.target.value)} disabled={sem} className="min-w-0 flex-1" data-campo-numero />
        <label className="inline-flex items-center gap-2 min-h-[44px] shrink-0 text-sm text-ink cursor-pointer select-none">
          <input type="checkbox" className="w-4 h-4 accent-acento" checked={sem} onChange={(e) => onValor(e.target.checked ? SEM_NUMERO : "")} data-sem-numero />
          Sem número
        </label>
      </div>
    </FormField>
  );
}
