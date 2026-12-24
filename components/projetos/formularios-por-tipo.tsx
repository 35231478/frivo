"use client";

import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import type { FormulariosDaObra } from "@/lib/formularios/da-atividade";

/** Um formulário por tipo de equipamento escolhido na OS da obra (teste e start-up): só os tipos que estão na OS */
export function FormulariosPorTipo({ dados, tipoIds, valores, onMudar }: {
  dados: FormulariosDaObra; tipoIds: ReadonlySet<string>; valores: Readonly<Record<string, string>>; onMudar: (tipoId: string, valor: string) => void;
}) {
  const tipos = dados.tipos.filter((t) => tipoIds.has(t.id));
  if (!tipos.length) return null;
  return (
    <div className="space-y-2" data-formularios-por-tipo>
      {tipos.map((t) => (
        <FormField key={t.id} label={`Formulário: ${t.nome}`} name={`formularios.${t.id}`}>
          <Select value={valores[t.id] ?? t.sugestao} onChange={(e) => onMudar(t.id, e.target.value)} data-formulario-do-tipo={t.id}>
            {dados.opcoes.map((o) => <option key={o.valor} value={o.valor}>{o.nome}</option>)}
          </Select>
        </FormField>
      ))}
    </div>
  );
}
/** O que vai no pedido: o valor de cada tipo presente (o sugerido, quando ninguém mexeu) */
export const escolhasDosTipos = (dados: FormulariosDaObra | null, tipoIds: ReadonlySet<string>, valores: Readonly<Record<string, string>>) =>
  Object.fromEntries((dados?.tipos ?? []).filter((t) => tipoIds.has(t.id)).map((t) => [t.id, valores[t.id] ?? t.sugestao]));
