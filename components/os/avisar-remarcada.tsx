"use client";

import { Dica } from "@/components/ui/dica";
import { toast } from "@/components/ui/avisos";

export const ROTULO_AVISAR_CLIENTE = "Avisar o cliente por e-mail";
const DICA_AVISAR = "Vai o e-mail \"Visita remarcada\" com o novo dia e a hora para os contatos de OS do cliente. O resultado fica no Histórico da OS.";

/** A visita mudou na Agenda ou na Linha do tempo: manda o e-mail ao cliente e diz se foi (app/api/despacho/avisar-remarcada) */
export async function avisarClienteRemarcada(atividadeId: string, motivo?: string): Promise<void> {
  try {
    const r = await fetch("/api/despacho/avisar-remarcada", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ atividadeId, ...(motivo && { motivo }) }),
    });
    const d = await r.json().catch(() => ({}));
    if (r.ok && d.avisado) toast("Cliente avisado por e-mail.");
    else toast(`Cliente sem aviso: ${d.motivo ?? d.erro ?? "não foi possível enviar o e-mail"}`, "erro");
  } catch {
    toast("Cliente sem aviso: sem conexão.", "erro");
  }
}

/** A caixa das janelas que mudam o dia ou a hora. Vem desmarcada: o e-mail só sai quando a pessoa pede */
export function CaixaAvisarCliente({ marcada, onMudar, desativada }: { marcada: boolean; onMudar: (v: boolean) => void; desativada?: boolean }) {
  return (
    <div className="flex items-center gap-2 text-sm text-ink" data-avisar-cliente>
      <label className="flex items-center gap-2 max-lg:min-h-11">
        <input type="checkbox" checked={marcada} disabled={desativada} onChange={(e) => onMudar(e.target.checked)} className="w-4 h-4 accent-acento" />
        {ROTULO_AVISAR_CLIENTE}
      </label>
      <Dica texto={DICA_AVISAR} rotulo={ROTULO_AVISAR_CLIENTE} />
    </div>
  );
}
