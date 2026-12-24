"use client";

import { Select } from "@/components/ui/select";
import { LABEL_REGIME, REGIMES, type Regime } from "@/lib/nfse/regras";

/**
 * O regime de tributação com a caixa "Optante MEI" ao lado, como no Conta Azul. O dado é o mesmo dos Dados fiscais: o MEI
 * é um dos regimes, dentro do Simples Nacional, então a caixa marcada grava "MEI" e a lista mostra Simples Nacional.
 */
export function CampoRegimeTributario({ id, value, onChange }: { /** Vem do FormField: liga o rótulo ao campo */ id?: string; value: string; onChange: (v: Regime) => void }) {
  const mei = value === "MEI";
  // Sem regime escolhido também pode marcar: o MEI já é a escolha
  const podeMei = !value || mei || value === "SIMPLES_NACIONAL";
  return (
    <div className="flex items-center gap-x-4 gap-y-2 flex-wrap" data-regime-tributario>
      <div className="flex-1 min-w-[11rem]">
        <Select id={id} value={mei ? "SIMPLES_NACIONAL" : value} placeholder={value ? undefined : "Escolha…"} onChange={(e) => e.target.value && onChange(e.target.value as Regime)}>
          {REGIMES.filter((r) => r !== "MEI").map((r) => <option key={r} value={r}>{LABEL_REGIME[r]}</option>)}
        </Select>
      </div>
      <label className={`flex items-center gap-2 text-sm min-h-[42px] ${podeMei ? "text-ink" : "text-ink-subtle"}`}>
        <input type="checkbox" checked={mei} disabled={!podeMei} onChange={(e) => onChange(e.target.checked ? "MEI" : "SIMPLES_NACIONAL")}
          className="w-4 h-4 rounded border-surface-border accent-primary-600" data-optante-mei />
        Optante MEI
      </label>
    </div>
  );
}
