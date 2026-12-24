"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FilePlus2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/avisos";
import { Dica } from "@/components/ui/dica";
import { resumoDosRascunhos, type ResultadoRascunhos } from "@/lib/pmoc-do-contrato";

/** O texto do aviso: quais locais do contrato ainda estão sem plano */
export function textoLocaisSemPlano(nomes: string[]): string {
  if (nomes.length === 1) return `O local ${nomes[0]} ainda não tem plano.`;
  const lista = nomes.length <= 3 ? `: ${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}` : "";
  return `${nomes.length} locais ainda não têm plano${lista}.`;
}

/**
 * Item 3 (PMOC 12/2026), na aba "Planos de manutenção" do contrato: "Criar planos para os locais sem plano" cria um
 * rascunho por local de uma vez (POST /api/pmocs/do-contrato), sem repetir o local que já tem plano ligado ao contrato.
 * O rascunho não gera OS; quem publica é a pessoa, depois de conferir.
 */
export function CriarPlanosDosLocais({ contratoId, nomes }: { contratoId: string; nomes: string[] }) {
  const router = useRouter();
  const [criando, setCriando] = useState(false);
  const [erro, setErro] = useState("");

  async function criar() {
    setCriando(true); setErro("");
    try {
      const res = await fetch("/api/pmocs/do-contrato", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contratoId }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { setErro(d.erro ?? "Não foi possível criar os planos. Tente de novo."); return; }
      toast(resumoDosRascunhos(d as ResultadoRascunhos));
      router.refresh();
    } catch { setErro("Sem conexão. Tente de novo."); } finally { setCriando(false); }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-surface-border bg-surface-alt px-3 py-2" data-locais-sem-plano={nomes.length}>
      <p className="text-sm flex items-center gap-1.5 min-w-0">
        <span className="min-w-0">{textoLocaisSemPlano(nomes)}</span>
        <Dica rotulo="Planos em rascunho" texto="Um plano por local, já com o cliente, o contrato, a vigência, a frequência, o RT, a ART e os equipamentos ativos do local. Fica em rascunho: confira e publique." />
      </p>
      <Button type="button" size="sm" variant="secondary" loading={criando} onClick={() => void criar()} data-criar-planos-dos-locais>
        <FilePlus2 className="w-3.5 h-3.5" aria-hidden="true" /> Criar planos para os locais sem plano
      </Button>
      {erro && <p role="alert" className="w-full text-xs text-atrasado-texto" data-erro-criar-planos>{erro}</p>}
    </div>
  );
}
