"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { RefreshCw } from "lucide-react";

/**
 * Confere no banco os boletos em aberto e diz o resultado em uma frase. Uma só para o botão do topo e o menu do celular
 * (PR 6). `ok` = o banco respondeu (a lista se atualiza).
 */
export async function sincronizarBoletos(): Promise<{ ok: boolean; msg: string }> {
  try {
    const res = await fetch("/api/inter/sincronizar", { method: "POST" });
    const d = await res.json();
    if (!res.ok) return { ok: false, msg: d.erro ?? "Não foi possível sincronizar. Tente de novo." };
    return { ok: true, msg: `${d.total} ${d.total === 1 ? "boleto conferido" : "boletos conferidos"}: ${d.pagos} ${d.pagos === 1 ? "pago" : "pagos"}, ${d.cancelados} ${d.cancelados === 1 ? "cancelado" : "cancelados"}.` };
  } catch { return { ok: false, msg: "Sem conexão. Tente de novo." }; }
}

export function SincronizarBoletos() {
  const router = useRouter();
  const [carregando, setCarregando] = useState(false);
  const [msg, setMsg] = useState("");

  async function sincronizar() {
    setCarregando(true); setMsg("");
    try {
      const r = await sincronizarBoletos();
      setMsg(r.msg);
      if (r.ok) router.refresh();
    } finally { setCarregando(false); }
  }

  return (
    <div className="flex items-center gap-2">
      {msg && <span className="text-xs text-ink-muted">{msg}</span>}
      <Button type="button" variant="secondary" loading={carregando} onClick={sincronizar}>
        <RefreshCw className="w-4 h-4" /> Sincronizar boletos
      </Button>
    </div>
  );
}
