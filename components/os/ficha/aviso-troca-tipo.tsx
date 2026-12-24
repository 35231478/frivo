"use client";

import { useEffect, useState } from "react";
import { Info } from "lucide-react";
import type { FormularioDaOs } from "@/lib/os/ficha/formularios-field";

/** Os formulários desta atividade com resposta (o checklist é do equipamento e não muda com o Tipo de OS) */
export const respondidosDaAtividade = (formularios: Pick<FormularioDaOs, "atividade" | "origem" | "tipo" | "situacao">[], atividadeId: string): string[] =>
  [...new Set(formularios.filter((f) => f.atividade.id === atividadeId && f.origem !== "checklist" && f.situacao !== "NAO_RESPONDIDO").map((f) => f.tipo))];

/**
 * Editar atividade: ao trocar o Tipo de OS com formulário já respondido, diz o que acontece com a resposta (fica na aba
 * Formulários e no relatório) e que o tipo novo pode pedir outro. Sem resposta, nada aparece. Não impede a troca.
 */
export function AvisoTrocaTipo({ osId, atividadeId, trocou }: { osId: string; atividadeId: string; trocou: boolean }) {
  const [respondidos, setRespondidos] = useState<string[] | null>(null);
  useEffect(() => {
    if (!trocou || respondidos) return;
    let vivo = true;
    fetch(`/api/ordens/${osId}/formularios`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (vivo && Array.isArray(d?.formularios)) setRespondidos(respondidosDaAtividade(d.formularios, atividadeId)); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [trocou, respondidos, osId, atividadeId]);
  if (!trocou || !respondidos?.length) return null;
  return (
    <p role="status" data-aviso-troca-tipo className="flex items-start gap-1.5 sm:col-span-2 rounded-lg border border-atencao/20 bg-atencao-claro px-2.5 py-1.5 text-xs text-atencao-texto">
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
      <span>Já respondido: {respondidos.join(", ")}. As respostas continuam em Formulários e no relatório. O novo tipo pode pedir outro formulário para concluir.</span>
    </p>
  );
}
