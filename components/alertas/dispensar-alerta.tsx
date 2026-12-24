"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { EyeOff, RotateCcw } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { atualizarSino } from "@/lib/ui/sino";
import type { IdDispensavel } from "@/lib/alertas/dispensados";

/** Dispensar um alerta de Pendências (some daqui e do sino, sem voltar) ou mostrar de novo o que já foi dispensado. */
export function DispensarAlerta({ id, rotulo, dispensado = false }: { id: IdDispensavel; rotulo: string; dispensado?: boolean }) {
  const router = useRouter();
  const [enviando, setEnviando] = useState(false);

  async function gravar(dispensar: boolean) {
    setEnviando(true);
    const r = await fetch("/api/alertas/dispensados", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, dispensar }),
    }).catch(() => null);
    setEnviando(false);
    if (!r?.ok) { toast("Não foi possível salvar. Tente de novo.", "erro"); return; }
    router.refresh();
    atualizarSino();
    if (dispensar) toast("Alerta dispensado. Fica em Dispensados, no fim da tela.", "sucesso", { rotulo: "Desfazer", onClick: () => void gravar(false) });
  }

  return dispensado ? (
    <button type="button" disabled={enviando} onClick={() => void gravar(false)} data-mostrar-alerta={id} aria-label={`Mostrar de novo: ${rotulo}`}
      className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 px-2 text-sm font-medium text-primary-700 hover:text-primary-800 disabled:opacity-60">
      <RotateCcw className="w-4 h-4" aria-hidden /> Mostrar de novo
    </button>
  ) : (
    <button type="button" disabled={enviando} onClick={() => void gravar(true)} data-dispensar-alerta={id} aria-label={`Dispensar: ${rotulo}`} title="Dispensar"
      className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-md text-ink-subtle hover:bg-surface-alt hover:text-ink disabled:opacity-60">
      <EyeOff className="w-4 h-4" aria-hidden />
    </button>
  );
}
