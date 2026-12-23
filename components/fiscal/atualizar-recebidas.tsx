"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RefreshCw } from "lucide-react";
import { toast } from "@/components/ui/avisos";
import { cn } from "@/lib/utils";

export function mensagemDaBusca(novas: number, incompleta: boolean, importadas = 0) {
  const base = novas === 0 ? "Nenhuma nota nova." : novas === 1 ? "1 nota nova." : `${novas} notas novas.`;
  const contas = importadas === 0 ? "" : importadas === 1 ? " 1 conta a pagar gerada." : ` ${importadas} contas a pagar geradas.`;
  return `${base}${contas}${incompleta ? " As demais entram na próxima atualização." : ""}`;
}

/** "Atualizar lista": busca agora no PlugNotas as notas emitidas contra a empresa (só com a busca ligada) */
export function AtualizarRecebidas({ secundario }: { secundario?: boolean }) {
  const router = useRouter();
  const [atualizando, setAtualizando] = useState(false);
  async function atualizar() {
    setAtualizando(true);
    try {
      const r = await fetch("/api/fiscal/recebidas/atualizar", { method: "POST" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { toast(d.erro ?? "Não foi possível buscar as notas agora. Tente de novo.", "erro"); router.refresh(); return; }
      toast(d.motivo === "cedo" ? "A lista acabou de ser atualizada." : mensagemDaBusca(d.novas ?? 0, !!d.incompleta, d.importadas ?? 0));
      router.refresh();
    } catch {
      toast("Sem conexão. Tente de novo.", "erro");
    } finally {
      setAtualizando(false);
    }
  }
  return (
    <button type="button" onClick={atualizar} disabled={atualizando} className={cn(secundario ? "btn-secondary" : "btn-primary", "shrink-0 h-9 py-0 max-sm:px-3")} aria-label="Atualizar lista" title="Atualizar lista" data-atualizar-recebidas>
      {atualizando ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <RefreshCw className="w-4 h-4" aria-hidden />}
      <span className="hidden sm:inline">Atualizar lista</span>
    </button>
  );
}
