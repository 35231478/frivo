"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileBadge, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dica } from "@/components/ui/dica";
import { StatusPill } from "@/components/ui/status-pill";
import { toast } from "@/components/ui/avisos";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useModulos } from "@/components/providers/modulos-provider";
import { cn } from "@/lib/utils";
import { DICA_PMOC_OBRIGATORIO, ROTULO_PMOC_OBRIGATORIO, textoSemCapacidade, textoSugestao, textoTotalLocal } from "@/lib/projetos/sugestao";
import type { SugestaoTela } from "@/lib/projetos/sugestao-server";

const LINK = "inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-colors px-3 py-1.5 text-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-acento focus-visible:ring-offset-2";

/**
 * O-5 (PR D): depois da entrega, a sugestão de contrato de manutenção ou plano PMOC para os equipamentos instalados.
 * Só sugere: cada botão abre a tela de criação já preenchida, e nada nasce sem o salvar de quem usa. "Agora não"
 * esconde o cartão desta obra (Projetos › Editar). Com o local do PMOC a partir do limite da lei, o selo "Obrigatório
 * por lei", o total do local e quantos equipamentos estão sem capacidade; abaixo do limite, nada disso.
 */
export function SugestaoObra({ projetoId, sugestao, podeEditar, onDispensada, className }: {
  projetoId: string; sugestao: SugestaoTela | null; podeEditar: boolean; onDispensada: () => void; className?: string;
}) {
  const router = useRouter();
  const { pode } = usePermissoes();
  const { tem } = useModulos();
  const [dispensando, setDispensando] = useState(false);
  if (!sugestao) return null;
  const criaContrato = sugestao.contrato && pode("contratos", "criar") && tem("contratos");
  const criaPmoc = sugestao.pmoc && pode("pmoc", "criar") && tem("pmoc");
  if (!criaContrato && !criaPmoc) return null;

  async function dispensar() {
    setDispensando(true);
    try {
      const r = await fetch(`/api/projetos/${projetoId}/sugestao/dispensar`, { method: "POST" }).catch(() => null);
      const d = r ? await r.json().catch(() => null) : null;
      if (!r?.ok) { toast(d?.erro ?? "Não foi possível salvar. Tente de novo.", "erro"); return; }
      onDispensada();
      router.refresh();
    } finally { setDispensando(false); }
  }

  return (
    <section className={cn("card p-4 space-y-3 border-l-2 border-acento", className)} data-sugestao-obra>
      <div className="space-y-1">
        <h2 className="text-sm font-semibold text-ink">Manutenção dos equipamentos instalados</h2>
        <p className="text-sm text-ink" data-sugestao-texto>{textoSugestao({ ...sugestao, contrato: criaContrato, pmoc: criaPmoc })}</p>
        {criaPmoc && sugestao.pmocObrigatorio && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted" data-pmoc-obrigatorio>
            <span className="inline-flex items-center gap-1">
              <StatusPill tom="atencao" tamanho="sm" data-selo-pmoc-obrigatorio="">{ROTULO_PMOC_OBRIGATORIO}</StatusPill>
              <Dica rotulo="PMOC obrigatório" texto={sugestao.motivoPmoc ?? DICA_PMOC_OBRIGATORIO} lado="direita" />
            </span>
            <span data-total-local>{textoTotalLocal(sugestao.capacidadeBtuh)}</span>
          </div>
        )}
        {/* Sem capacidade cadastrada: não entra na soma; o aviso vale acima e abaixo do limite (pode ser o que falta para chegar a ele) */}
        {criaPmoc && sugestao.semCapacidade > 0 && <p className="text-xs text-atencao-texto" data-sem-capacidade>{textoSemCapacidade(sugestao.semCapacidade)}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {criaContrato && (
          <Link href={sugestao.linkContrato} className={cn(LINK, "bg-acento text-white hover:bg-acento-hover")} data-criar-contrato-obra>
            <FileText className="w-4 h-4" aria-hidden /> Criar contrato de manutenção
          </Link>
        )}
        {criaPmoc && (
          <Link href={sugestao.linkPmoc} className={cn(LINK, criaContrato ? "bg-white border border-surface-border text-acento hover:bg-acento-claro" : "bg-acento text-white hover:bg-acento-hover")} data-criar-pmoc-obra>
            <FileBadge className="w-4 h-4" aria-hidden /> Criar plano PMOC
          </Link>
        )}
        {podeEditar && <Button size="sm" variant="ghost" onClick={dispensar} loading={dispensando} data-dispensar-sugestao>Agora não</Button>}
      </div>
    </section>
  );
}
