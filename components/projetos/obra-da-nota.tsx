"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { HardHat } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { FormField } from "@/components/ui/form-field";
import { ErrosDoFormulario, ResumoDeErros, useErrosDoFormulario } from "@/components/ui/formulario-erros";
import { toast } from "@/components/ui/avisos";
import { formatarQtd } from "@/lib/estoque/regras";

export interface ItemObraNota { id: string; numeroItem: number; descricao: string; quantidade: number; unidade: string; projetoId: string | null }

const POR_ITEM = "__por_item__";

/**
 * Projetos O-3: a obra da nota de compra — a nota inteira ou item a item. O item que entra pelo estoque conta no custo
 * da obra quando é usado na OS; o resto conta pela nota (a regra está no custo real da obra).
 */
export function ObraDaNota({ notaId, itens, obras, podeEditar }: {
  notaId: string; itens: ItemObraNota[]; obras: { id: string; rotulo: string }[]; podeEditar: boolean;
}) {
  const router = useRouter();
  const unica = (l: (string | null)[]) => (new Set(l).size === 1 ? l[0] : POR_ITEM);
  const [porItem, setPorItem] = useState<Record<string, string>>(() => Object.fromEntries(itens.map((i) => [i.id, i.projetoId ?? ""])));
  const [modo, setModo] = useState<string>(() => (itens.length ? unica(itens.map((i) => i.projetoId ?? "")) ?? "" : ""));
  const [ocupado, setOcupado] = useState(false);
  const erros = useErrosDoFormulario();
  const rotulo = (id: string | null) => obras.find((o) => o.id === id)?.rotulo ?? null;

  async function salvar() {
    const corpo = itens.map((i) => ({ id: i.id, projetoId: (modo === POR_ITEM ? porItem[i.id] : modo) || null }));
    setOcupado(true);
    try {
      const r = await fetch(`/api/compras/notas/${notaId}/obra`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itens: corpo }) });
      const d = await r.json().catch(() => null);
      if (!r.ok) { erros.erroDaApi(d ?? {}, "Não foi possível ligar a nota à obra. Tente de novo."); return; }
      toast(d.mudou ? "Obra da nota gravada." : "Nada mudou.", d.mudou ? undefined : "info");
      router.refresh();
    } catch { erros.definirGeral("Sem conexão. Tente de novo."); erros.focar(); } finally { setOcupado(false); }
  }

  if (!podeEditar) {
    const ligadas = [...new Set(itens.map((i) => i.projetoId).filter((x): x is string => !!x))];
    if (!ligadas.length) return null;
    return (
      <div className="card p-4 text-sm" data-obra-nota-leitura>
        <p className="font-semibold flex items-center gap-2"><HardHat className="w-4 h-4 text-primary-600" aria-hidden /> Obra</p>
        <p className="mt-1 text-ink">{ligadas.map((id) => rotulo(id) ?? "Obra").join(" · ")}</p>
      </div>
    );
  }

  return (
    <ErrosDoFormulario valor={erros}>
      <div ref={erros.ref} className="card p-4 space-y-3" data-obra-nota>
        <p className="text-sm font-semibold flex items-center gap-2"><HardHat className="w-4 h-4 text-primary-600" aria-hidden /> Obra</p>
        {erros.temErros && <ResumoDeErros />}
        <FormField label="Obra da nota" name="itens.0.projetoId" className="sm:max-w-md">
          <Select value={modo} onChange={(e) => setModo(e.target.value)} aria-label="Obra da nota" data-campo-obra-nota>
            <option value="">Sem obra</option>
            {obras.map((o) => <option key={o.id} value={o.id}>{o.rotulo}</option>)}
            {itens.length > 1 && <option value={POR_ITEM}>Por item</option>}
          </Select>
        </FormField>
        {modo === POR_ITEM && (
          <ul className="divide-y divide-surface-border border border-surface-border rounded-lg" data-obra-por-item>
            {itens.map((i, k) => (
              <li key={i.id} className="p-2.5 flex flex-col sm:flex-row sm:items-center gap-2 justify-between" data-obra-item={i.numeroItem}>
                <span className="text-sm text-ink min-w-0 break-words">{i.numeroItem}. {i.descricao} <span className="text-ink-muted">· {formatarQtd(i.quantidade)} {i.unidade}</span></span>
                <FormField label={`Obra do item ${i.numeroItem}`} rotuloOculto name={`itens.${k}.projetoId`} className="sm:w-72 shrink-0">
                  <Select value={porItem[i.id] ?? ""} onChange={(e) => setPorItem((m) => ({ ...m, [i.id]: e.target.value }))}>
                    <option value="">Sem obra</option>
                    {obras.map((o) => <option key={o.id} value={o.id}>{o.rotulo}</option>)}
                  </Select>
                </FormField>
              </li>
            ))}
          </ul>
        )}
        <div className="flex justify-end">
          <Button size="sm" onClick={salvar} loading={ocupado} data-salvar-obra-nota>Salvar obra</Button>
        </div>
      </div>
    </ErrosDoFormulario>
  );
}
