"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/avisos";

/** Reativar a conta em encerramento, em um clique. Recarrega a página inteira: o acesso volta ao normal em todas as telas. */
export function ReativarConta({ className, variante = "primary" }: { className?: string; variante?: "primary" | "secondary" }) {
  const [enviando, setEnviando] = useState(false);
  async function reativar() {
    setEnviando(true);
    try {
      const r = await fetch("/api/configuracoes/encerrar-conta/reativar", { method: "POST" });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { window.location.reload(); return; }
      toast(d.erro ?? "Não foi possível reativar a conta. Tente de novo.", "erro");
    } catch { toast("Sem conexão. Tente de novo.", "erro"); }
    setEnviando(false);
  }
  return <Button type="button" variant={variante} className={className} loading={enviando} onClick={reativar} data-reativar-conta>Reativar conta</Button>;
}
