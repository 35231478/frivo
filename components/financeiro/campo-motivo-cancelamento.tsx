"use client";

import { FormField } from "@/components/ui/form-field";
import { Textarea } from "@/components/ui/textarea";
import { MAX_MOTIVO_CANCELAMENTO } from "@/lib/financeiro/motivo-cancelamento";

/**
 * Campo do motivo do cancelamento da conta a pagar (D12, 05/12): o mesmo na conta avulsa e na que se repete.
 * O motivo fica na conta e aparece no detalhe dela.
 */
export function CampoMotivoCancelamento({ valor, onChange }: { valor: string; onChange: (v: string) => void }) {
  return (
    <FormField label="Motivo" required hint="Fica guardado no detalhe da conta.">
      <Textarea value={valor} onChange={(e) => onChange(e.target.value)} rows={2} maxLength={MAX_MOTIVO_CANCELAMENTO}
        placeholder="Ex.: cobrança em duplicidade" aria-label="Motivo" data-motivo-cancelamento />
    </FormField>
  );
}
