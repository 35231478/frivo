"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Loader2 } from "lucide-react";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { toast } from "@/components/ui/avisos";
import { cn } from "@/lib/utils";
import { ALVO_TOQUE } from "@/lib/listas/alvo-toque";

/** Cria a cópia e abre no editor (também pelo menu "Mais" do cabeçalho do plano) */
export async function copiarPmoc(id: string, ir: (url: string) => void): Promise<void> {
  try {
    const res = await fetch(`/api/pmocs/${id}/copia`, { method: "POST" });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { toast(d.erro ?? "Não foi possível copiar o PMOC. Tente de novo.", "erro"); return; }
    ir(`/pmoc/${d.id}?copia=1`);
  } catch { toast("Sem conexão. Tente de novo.", "erro"); }
}

/** "Criar cópia": duplica como Rascunho (sem a ART) e abre a cópia no editor. Exige pmoc.criar. */
export function PmocCopiarBotao({ id, variante = "icone" }: { id: string; variante?: "icone" | "botao" }) {
  const router = useRouter();
  const { pode } = usePermissoes();
  const [carregando, setCarregando] = useState(false);
  if (!pode("pmoc", "criar")) return null;

  async function copiar() {
    setCarregando(true);
    try { await copiarPmoc(id, router.push); } finally { setCarregando(false); }
  }

  const Icone = carregando ? Loader2 : Copy;
  return variante === "icone" ? (
    <button type="button" title="Criar cópia" aria-label="Criar cópia" onClick={copiar} disabled={carregando}
      className={cn(ALVO_TOQUE, "p-1.5 rounded-md text-ink-muted hover:text-primary-600 hover:bg-surface-alt disabled:opacity-50")}>
      <Icone className={carregando ? "w-4 h-4 animate-spin" : "w-4 h-4"} />
    </button>
  ) : (
    <button type="button" onClick={copiar} disabled={carregando}
      className="inline-flex items-center gap-1.5 text-sm border border-surface-border rounded-lg px-3 py-2 bg-white text-ink hover:bg-surface-alt disabled:opacity-50">
      <Icone className={carregando ? "w-4 h-4 animate-spin" : "w-4 h-4"} /> Criar cópia
    </button>
  );
}
