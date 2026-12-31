"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AbrirArt } from "@/components/arts/abrir-art";
import { Button } from "@/components/ui/button";
import { confirmar, toast } from "@/components/ui/avisos";
import { numeroArt } from "@/lib/arts/rotulo";
import { formatarData } from "@/lib/utils";

/** A ART do plano vigente, oferecida ao contrato sem ART atual (lib/arts/do-contrato, `artsSugeridas`) */
export interface Sugestao { id: string; numero: string; termino: string | null; planos: string[] }

/** "PMOC 2027, término 31/12/2027" */
export const detalheDaSugestao = (a: Sugestao) => `${a.planos.join(", ")}, ${a.termino ? `término ${formatarData(a.termino)}` : "sem término"}`;

/** Decisão do Edione (31/12): o Frivo só sugere. O contrato muda depois de Usar e da confirmação. */
export function ArtSugeridaDoContrato({ contratoId, sugestoes, podeEditar, veClientes }: { contratoId: string; sugestoes: Sugestao[]; podeEditar: boolean; veClientes: boolean }) {
  const router = useRouter();
  const [ocupada, setOcupada] = useState<string | null>(null);
  if (!sugestoes.length) return null;

  async function usar(a: Sugestao) {
    if (!(await confirmar({ titulo: `Usar a ART ${numeroArt(a.numero)} neste contrato?`, mensagem: `${detalheDaSugestao(a)}. O contrato passa a mostrá-la como atual.`, confirmarTexto: "Usar" }))) return;
    setOcupada(a.id);
    const r = await fetch(`/api/contratos/${contratoId}/art`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ artId: a.id }) }).catch(() => null);
    setOcupada(null);
    if (!r?.ok) { toast((await r?.json().catch(() => null))?.erro ?? "Não foi possível salvar. Tente de novo.", "erro"); return; }
    toast("Salvo.");
    router.refresh();
  }

  return (
    <ul className="mt-3 divide-y divide-surface-linha rounded-lg border border-surface-linha" data-arts-sugeridas>
      {sugestoes.map((a) => (
        <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 text-sm" data-art-sugerida={a.numero}>
          <span className="min-w-[12rem] flex-1 text-ink-muted">
            <span className="block font-medium text-ink">
              ART do plano vigente: {veClientes
                ? <AbrirArt artId={a.id} className="text-acento hover:underline tabular-nums">{numeroArt(a.numero)}</AbrirArt>
                : <span className="tabular-nums">{numeroArt(a.numero)}</span>}
            </span>
            {detalheDaSugestao(a)}
          </span>
          {podeEditar && <Button type="button" size="sm" variant="secondary" loading={ocupada === a.id} disabled={!!ocupada} onClick={() => void usar(a)} data-usar-art>Usar esta ART</Button>}
        </li>
      ))}
    </ul>
  );
}
