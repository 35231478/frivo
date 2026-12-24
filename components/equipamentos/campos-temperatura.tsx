"use client";
/** Câmara fria: a faixa de temperatura no cadastro do equipamento (lib/equipamento/temperatura). */
import { FormField, FormGrid } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { faixaTrocada, lerTemperatura, MSG_FAIXA_TROCADA, MSG_TEMPERATURA } from "@/lib/equipamento/temperatura";

type Campos = { temperaturaMin: string; temperaturaMax: string };
export const temperaturaNoCampo = (v: unknown) => (typeof v === "number" ? String(v).replace(".", ",") : "");

export function errosDaTemperatura(f: Campos): Partial<Record<keyof Campos, string>> {
  const min = lerTemperatura(f.temperaturaMin), max = lerTemperatura(f.temperaturaMax);
  if (Number.isNaN(min) || Number.isNaN(max)) return { ...(Number.isNaN(min) && { temperaturaMin: MSG_TEMPERATURA }), ...(Number.isNaN(max) && { temperaturaMax: MSG_TEMPERATURA }) };
  return faixaTrocada(min, max) ? { temperaturaMax: MSG_FAIXA_TROCADA } : {};
}

export function CamposTemperatura({ form, set }: { form: Campos; set: (campo: string, valor: string) => void }) {
  return (
    <FormGrid cols={3}>
      <FormField label="Temperatura mínima (°C)" name="temperaturaMin">
        <Input value={form.temperaturaMin} onChange={(e) => set("temperaturaMin", e.target.value)} placeholder="Ex: -22" name="temperaturaMin" autoComplete="off" />
      </FormField>
      <FormField label="Temperatura máxima (°C)" name="temperaturaMax" dica="A medição fora da faixa avisa o técnico e o escritório. Não impede a conclusão da OS.">
        <Input value={form.temperaturaMax} onChange={(e) => set("temperaturaMax", e.target.value)} placeholder="Ex: -18" name="temperaturaMax" autoComplete="off" />
      </FormField>
    </FormGrid>
  );
}
