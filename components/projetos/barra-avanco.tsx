import { cn } from "@/lib/utils";
import { textoPercentual } from "@/lib/projetos/regras";

/** O avanço físico (0 a 100) em barra com o número ao lado; `esperado` marca onde a obra deveria estar hoje */
export function BarraAvanco({ percentual, esperado, compacta, className }: { percentual: number; esperado?: number | null; compacta?: boolean; className?: string }) {
  const v = Math.max(0, Math.min(100, percentual));
  return (
    <div className={cn("flex items-center gap-2 min-w-0", className)} data-avanco={v}>
      <div className={cn("relative flex-1 rounded-full bg-surface-linha overflow-hidden", compacta ? "h-1.5 min-w-[48px]" : "h-2")}
        role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={v} aria-label="Avanço físico">
        <div className="absolute inset-y-0 left-0 rounded-full bg-acento" style={{ width: `${v}%` }} />
        {esperado !== null && esperado !== undefined && (
          <div className="absolute inset-y-0 w-0.5 bg-ink-muted" style={{ left: `calc(${Math.max(0, Math.min(100, esperado))}% - 1px)` }} title={`Esperado hoje: ${textoPercentual(esperado)}`} data-esperado={esperado} />
        )}
      </div>
      <span className="text-xs font-semibold tabular-nums text-ink shrink-0 w-12 text-right">{textoPercentual(v)}</span>
    </div>
  );
}
