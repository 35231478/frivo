"use client";
/**
 * O SINAL DE MENOS das temperaturas (24/12): o teclado de números do iPhone não tem o "-", e a câmara a -18 °C ia
 * gravada como 18. Um botão ao lado do número troca o sinal, antes ou depois de digitar.
 */
import { grandezaDoItem } from "@/lib/checklist/faixas";
import { cn } from "@/lib/utils";

/** A medição pode ser negativa: temperatura em °C ou °F, menos as do ar e da água do ar-condicionado (já reconhecidas) */
export const podeSerNegativa = (item: { texto: string; unidade: string | null | undefined; grandeza?: string | null }) =>
  /^[°º]\s*[cf]$/i.test((item.unidade ?? "").trim()) && !grandezaDoItem({ texto: item.texto, tipoResposta: "MEDICAO", grandeza: item.grandeza });

export const trocarSinal = (t: string) => { const s = t.trim(); return s.startsWith("-") ? s.slice(1) : `-${s}`; };

export function SinalDeMenos({ negativo, desabilitado, onTrocar }: { negativo: boolean; desabilitado?: boolean; onTrocar: () => void }) {
  return (
    // Segurar o foco no campo: o toque no botão não fecha o teclado nem grava antes de trocar o sinal
    <button type="button" aria-label="Temperatura negativa" aria-pressed={negativo} disabled={desabilitado} onPointerDown={(ev) => ev.preventDefault()} onMouseDown={(ev) => ev.preventDefault()} onClick={onTrocar} data-sinal-de-menos
      className={cn("shrink-0 w-11 rounded-card border-2 text-xl font-bold touch-target disabled:opacity-40", negativo ? "border-ink bg-surface-linha text-ink" : "border-surface-border bg-white text-ink-muted")}>−</button>
  );
}
