"use client";

/**
 * Frivo IA no app: o "Antes de começar" da OS, recolhido entre o "O que fazer" e os "Detalhes da OS" (o mesmo cartão
 * recolhível). Até 3 linhas que vêm prontas no retrato (vale sem sinal); sem linhas, nada aparece. A linha da última
 * visita, quando é a mesma do "Atendimento anterior", abre aquele cartão em vez de repetir o resumo.
 * Regras: lib/tecnico/antes-de-comecar.ts; servidor: lib/tecnico/antes-de-comecar-server.ts.
 */
import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { EVENTO_ABRIR_ANTERIOR, antesNaTela, partesDaLinha, type LinhaAntes } from "@/lib/tecnico/antes-de-comecar";
import type { ExecucaoTela, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

/** O texto da linha: o rótulo (antes do primeiro ": ") em negrito */
function TextoLinha({ texto }: { texto: string }) {
  const { rotulo, resto } = partesDaLinha(texto);
  return <><span className="font-semibold">{rotulo}</span>{resto && <>: {resto}</>}</>;
}

export function BlocoAntesDeComecar({ r, x }: { r: Pick<RetratoAtividade, "antes" | "continuidade">; x: Pick<ExecucaoTela, "atividade" | "naoConcluida"> }) {
  const [aberto, setAberto] = useState(false);
  const linhas = r.antes?.linhas ?? [];
  if (!linhas.length || x.naoConcluida || !antesNaTela(x.atividade.status)) return null;
  const anteriorId = r.continuidade?.anterior?.id ?? null;
  const abreAnterior = (l: LinhaAntes) => l.assunto === "visita" && !!l.atividadeId && l.atividadeId === anteriorId;
  return (
    <div className="rounded-card border border-surface-border bg-white overflow-hidden" data-antes-de-comecar={linhas.length}>
      <button type="button" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} aria-controls="antes-de-comecar" data-abrir-antes
        className="w-full min-h-[52px] px-4 py-2 flex items-center justify-between gap-3 text-left text-base font-semibold text-ink active:bg-surface-alt touch-target">
        Antes de começar
        <ChevronDown className={cn("w-5 h-5 shrink-0 text-ink-muted transition-transform duration-200 motion-reduce:transition-none", aberto && "rotate-180")} aria-hidden />
      </button>
      {aberto && (
        <ul id="antes-de-comecar" className="border-t border-surface-border divide-y divide-surface-border">
          {linhas.map((l, i) => (
            <li key={`${l.assunto}-${i}`} data-linha-antes={l.assunto}>
              {abreAnterior(l) ? (
                <button type="button" onClick={() => window.dispatchEvent(new Event(EVENTO_ABRIR_ANTERIOR))} data-abrir-anterior-pelo-antes
                  className="w-full min-h-[48px] px-4 py-3 flex items-center gap-2 text-left text-base text-ink leading-snug active:bg-surface-alt touch-target">
                  <span className="min-w-0 flex-1 break-words"><TextoLinha texto={l.texto} /></span>
                  <ChevronRight className="w-5 h-5 shrink-0 text-ink-subtle" aria-hidden />
                </button>
              ) : (
                <p className="px-4 py-3 text-base text-ink leading-snug break-words"><TextoLinha texto={l.texto} /></p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
