"use client";

/**
 * Os litros e o veículo da despesa de campo (lib/execucao/veiculo-despesa): os mesmos dois campos no app, no "Adicionar
 * despesa" da OS e no "Corrigir despesa". Os litros só aparecem no combustível; o veículo, no combustível, no pedágio e
 * no estacionamento, quando a empresa tem veículos.
 */
import { useEffect, useState } from "react";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { lerLitros, litrosValidos, MSG_LITROS, nomeDoVeiculo, pedeLitros, pedeVeiculo, type VeiculosDaDespesa } from "@/lib/execucao/veiculo-despesa";
import { cn } from "@/lib/utils";

/** O texto dos litros não se lê como litros (vazio pode: é opcional) */
export function litrosErrados(categoria: string | null | undefined, texto: string): boolean {
  const n = lerLitros(texto);
  return pedeLitros(categoria) && n !== null && !litrosValidos(n);
}

export function CamposVeiculoDespesa({ categoria, litros, onLitros, veiculoId, onVeiculo, veiculos, atual, app = false }: {
  categoria: string | null | undefined; litros: string; onLitros: (t: string) => void;
  veiculoId: string; onVeiculo: (id: string) => void; veiculos: VeiculosDaDespesa | null;
  /** O veículo já gravado, se ele saiu da lista (inativado depois) */
  atual?: { id: string; placa: string } | null;
  /** No app, os campos têm a altura do dedo */
  app?: boolean;
}) {
  const comLitros = pedeLitros(categoria);
  const lista = veiculos?.lista ?? [];
  const foraDaLista = atual && !lista.some((v) => v.id === atual.id) ? atual : null;
  const comVeiculo = pedeVeiculo(categoria) && (lista.length > 0 || !!foraDaLista);
  if (!comLitros && !comVeiculo) return null;
  const alto = app ? "rounded-card h-12 text-base" : undefined;
  return (
    <div className={cn("grid gap-2", comLitros && comVeiculo && (app ? "grid-cols-[7rem_1fr]" : "sm:grid-cols-2 sm:gap-3"))} data-campos-veiculo-despesa>
      {comLitros && (
        <FormField label={app ? "Litros" : "Litros (opcional)"} name="litros" error={litrosErrados(categoria, litros) ? MSG_LITROS : undefined}>
          <Input value={litros} onChange={(e) => onLitros(e.target.value)} inputMode="decimal" placeholder={app ? "Opcional" : undefined} autoComplete="off" aria-label="Litros abastecidos" data-litros-despesa className={cn(alto, "tabular-nums")} />
        </FormField>
      )}
      {comVeiculo && (
        <FormField label="Veículo" name="veiculoId">
          <Select value={veiculoId} onChange={(e) => onVeiculo(e.target.value)} aria-label="Veículo da despesa" data-veiculo-despesa className={alto}>
            <option value="">Sem veículo</option>
            {foraDaLista && <option value={foraDaLista.id}>{foraDaLista.placa}</option>}
            {lista.map((v) => <option key={v.id} value={v.id}>{nomeDoVeiculo(v)}</option>)}
          </Select>
        </FormField>
      )}
    </div>
  );
}

/** No escritório: os veículos da empresa e o de cada dia do colaborador (vazio = só a lista). null = carregando ou sem veículos */
export function useVeiculosDaDespesa(tecnicoId: string, ligado = true): VeiculosDaDespesa | null {
  const [veiculos, setVeiculos] = useState<VeiculosDaDespesa | null>(null);
  useEffect(() => {
    if (!ligado) return;
    let vivo = true;
    fetch(`/api/despesas-campo/veiculos?tecnicoId=${encodeURIComponent(tecnicoId)}`, { cache: "no-store" })
      .then(async (r) => (r.ok ? (await r.json())?.veiculos : null))
      .then((v) => { if (vivo) setVeiculos(v ?? null); }, () => { if (vivo) setVeiculos(null); });
    return () => { vivo = false; };
  }, [tecnicoId, ligado]);
  return veiculos;
}
