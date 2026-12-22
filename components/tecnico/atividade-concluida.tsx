"use client";

import { useState } from "react";
import { CheckCircle2, RotateCcw } from "lucide-react";
import { ReabrirOs } from "@/components/os/reabrir-os";
import { usePermissoes } from "@/components/providers/permissoes-provider";
import { useTecnico } from "@/components/tecnico/contexto";
import { cn } from "@/lib/utils";
import { MSG_CONCLUSAO_A_ENVIAR, resumoConcluidaLongo, textoConcluidaEm } from "@/lib/tecnico/somente-leitura";
import type { ExecucaoTela } from "@/lib/tecnico/offline/tipos";

/**
 * G12 (teste de campo de 19/12): a atividade concluída diz no topo da OS que está concluída, a hora e o resumo da
 * conclusão. A tela é só leitura (a OS inteira segue `bloqueada`); o "Reabrir" é o da OS (o mesmo do escritório, com a
 * permissão "Ordens de serviço › Reabrir OS" e o motivo), e só depois que a conclusão subiu: antes, o servidor ainda
 * não sabe que ela foi concluída.
 * Direção A (21/12): logo abaixo do cartão escuro da OS, o cartão branco com "Concluída às 16:40" e o resumo recolhido
 * (duas linhas e "Ver tudo").
 */
export function AtividadeConcluida({ x, agora, aEnviar }: { x: ExecucaoTela; agora: number; aEnviar: number }) {
  const { pode } = usePermissoes();
  const { motor } = useTecnico();
  const [reabrindo, setReabrindo] = useState(false);
  const [verTudo, setVerTudo] = useState(false);
  const resumo = (x.atividade.resumo ?? "").trim();
  const longo = resumoConcluidaLongo(resumo);
  const podeReabrir = pode("ordens", "reabrir") && aEnviar === 0;
  return (
    <section className="rounded-card bg-white border border-surface-border px-4 py-3 space-y-2" data-atividade-concluida aria-label="Atividade concluída">
      <div className="flex items-center gap-2">
        <CheckCircle2 className="w-5 h-5 shrink-0 text-success-600" aria-hidden />
        <h2 className="flex-1 text-base font-bold text-ink" data-concluida-em>
          {textoConcluidaEm(x.atividade.concluidaEm, agora)}
          {aEnviar > 0 && <span className="font-normal text-ink-muted" data-concluida-a-enviar> · {MSG_CONCLUSAO_A_ENVIAR}</span>}
        </h2>
        {podeReabrir && (
          <button type="button" onClick={() => setReabrindo(true)} data-reabrir-no-app
            className="shrink-0 -mr-2 px-2 inline-flex items-center gap-1.5 text-sm font-semibold text-primary-700 touch-target">
            <RotateCcw className="w-4 h-4" aria-hidden /> Reabrir
          </button>
        )}
      </div>
      {resumo && (
        <div className="border-t border-surface-border pt-2">
          <p className={cn("text-sm text-ink-muted whitespace-pre-line break-words", longo && !verTudo && "line-clamp-2")} data-resumo-concluida>{resumo}</p>
          {longo && (
            <button type="button" onClick={() => setVerTudo((v) => !v)} aria-expanded={verTudo} data-ver-tudo-concluida
              className="text-sm font-semibold text-primary-700 min-h-[44px] touch-target">{verTudo ? "Recolher" : "Ver tudo"}</button>
          )}
        </div>
      )}
      {podeReabrir && (
        <ReabrirOs osId={x.os.id} atividadeId={x.atividade.id} aberto={reabrindo} onFechar={() => setReabrindo(false)}
          // Reaberta: o retrato novo vem do servidor (a OS volta a ser editável no aparelho)
          onReaberto={() => { void motor?.baixarRetrato(x.atividade.id); }} />
      )}
    </section>
  );
}
