/**
 * O ESTADO numa linha de lista do app (docs/padrao-visual-app-tecnico.md, regras 2 e 3): a barra fina à esquerda
 * (exceção registrada em docs/design-system.md, uma definição só, a mesma largura do calendário) ou o ponto de cor,
 * sempre com o rótulo em texto. A cor é só do estado.
 */
import { cn } from "@/lib/utils";
import { LARGURA_BARRA } from "@/lib/calendario/cores";
import type { TomLinha } from "@/lib/tecnico/linha-os";

export const BARRA_TOM: Record<TomLinha, string> = {
  "a-fazer": "bg-surface-border", deslocamento: "bg-deslocamento", andamento: "bg-atencao", concluida: "bg-success-600", atrasada: "bg-atrasado", cancelada: "bg-surface-linha",
};
export const TEXTO_TOM: Record<TomLinha, string> = {
  "a-fazer": "text-ink-muted", deslocamento: "text-deslocamento-texto", andamento: "text-atencao-texto", concluida: "text-success-700", atrasada: "text-atrasado-texto", cancelada: "text-ink-muted",
};
/** O ponto de cor (fora de lista: o topo da OS) — o "a fazer" fica visível sobre o branco */
export const PONTO_TOM: Record<TomLinha, string> = { ...BARRA_TOM, "a-fazer": "bg-ink-subtle", cancelada: "bg-ink-subtle" };

/** A barra de estado da linha (o `li` em volta é `relative`) */
export function BarraEstado({ tom }: { tom: TomLinha }) {
  return <span className={cn("absolute inset-y-0 left-0", LARGURA_BARRA, BARRA_TOM[tom])} aria-hidden="true" data-barra-status />;
}

/** O ponto de cor e o rótulo em texto simples (sem pílula) */
export function PontoEstado({ tom, rotulo, className, ...dados }: { tom: TomLinha; rotulo: string; className?: string } & Record<`data-${string}`, string | undefined>) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 font-semibold", TEXTO_TOM[tom], className)} {...dados}>
      <span className={cn("w-2 h-2 shrink-0 rounded-full", PONTO_TOM[tom])} aria-hidden data-ponto-estado />
      {rotulo}
    </span>
  );
}
