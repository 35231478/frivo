import { cn, formatarData } from "@/lib/utils";
import { PONTO_TOM, TEXTO_TOM } from "@/components/tecnico/estado-linha";
import type { MarcoChamado } from "@/lib/portal/linha-do-tempo";

/**
 * A linha do tempo do chamado no portal (rodada 3, PR 2): um marco por etapa, de cima para baixo. O que aconteceu
 * tem ponto escuro, data e quem; o passo atual tem a cor do estado; o que ainda vem fica apagado, sem data.
 * Padrão visual: rótulo e número, sem frase, sem "às", cor só para estado.
 */
export function LinhaDoTempoChamado({ marcos }: { marcos: MarcoChamado[] }) {
  return (
    <ol className="relative" data-linha-do-tempo>
      {marcos.map((m, i) => (
        <li key={m.etapa} className="relative flex gap-3 pb-4 last:pb-0" data-marco={m.etapa} data-situacao={m.situacao}>
          {i < marcos.length - 1 && <span className="absolute left-[4px] top-3 bottom-0 w-px bg-surface-border" aria-hidden />}
          <span
            className={cn(
              "relative mt-1.5 w-2.5 h-2.5 shrink-0 rounded-full",
              m.situacao === "proximo" ? "bg-white border border-surface-border" : m.tom ? PONTO_TOM[m.tom] : "bg-ink-muted",
            )}
            aria-hidden
          />
          <div className="min-w-0">
            <p className={cn("text-sm", m.situacao === "proximo" ? "text-ink-muted" : cn("font-semibold", m.situacao === "atual" && m.tom && m.tom !== "a-fazer" ? TEXTO_TOM[m.tom] : "text-ink"))}>
              {m.rotulo}
            </p>
            {(m.quando || m.quem) && (
              <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-ink-muted">
                {m.quando && <span className="tabular-nums" data-marco-quando>{m.prefixo ? `${m.prefixo} ` : ""}{formatarData(m.quando, m.soData ? "dd/MM/yyyy" : "dd/MM/yyyy HH:mm")}</span>}
                {m.quem && <span data-marco-quem>{m.quem}</span>}
              </p>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
