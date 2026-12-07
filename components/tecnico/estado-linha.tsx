/**
 * O ESTADO numa linha de lista do app (docs/padrao-visual-app-tecnico.md, regras 2 e 3): o ponto de cor, sempre com
 * o rótulo em texto. A cor é só do estado. (Item 17: a barra fina à esquerda da lista de equipamentos deu lugar ao chip
 * do estado no cartão, components/tecnico/cartao-equipamento.tsx.)
 * A18: uma cor para cada sentido — azul do acento para "Em andamento" (varredura g2-10; o ponto pulsa enquanto o
 * cronômetro corre; só CSS, parado com "reduzir movimento": app/globals.css › .ponto-pulsando), verde para o concluído; cinza para o que está parado (a
 * fazer, pausada, no local, cancelada) e para o equipamento com falta; âmbar só no prazo; vermelho no atrasado e no erro.
 */
import { cn } from "@/lib/utils";
import type { TomLinha } from "@/lib/tecnico/linha-os";

export const BARRA_TOM: Record<TomLinha, string> = {
  "a-fazer": "bg-surface-border", deslocamento: "bg-deslocamento", andamento: "bg-atencao", concluida: "bg-success-600", atrasada: "bg-atrasado", cancelada: "bg-surface-linha",
  "em-curso": "bg-success-600", neutra: "bg-ink-subtle", pendente: "bg-ink-subtle",
};
export const TEXTO_TOM: Record<TomLinha, string> = {
  "a-fazer": "text-ink-muted", deslocamento: "text-deslocamento-texto", andamento: "text-atencao-texto", concluida: "text-success-700", atrasada: "text-atrasado-texto", cancelada: "text-ink-muted",
  // Varredura g2-10: "Em andamento" no azul do acento, o mesmo do chip do equipamento — verde fica só para feito/Normal
  "em-curso": "text-acento", neutra: "text-ink-muted", pendente: "text-ink",
};
/** O ponto de cor (fora de lista: o topo da OS) — o "a fazer" fica visível sobre o branco */
export const PONTO_TOM: Record<TomLinha, string> = { ...BARRA_TOM, "a-fazer": "bg-ink-subtle", cancelada: "bg-ink-subtle", "em-curso": "bg-acento" };

/**
 * O ponto de cor e o rótulo em texto simples (sem pílula). `pulsa`: o ponto verde do "Em andamento" com o cronômetro
 * correndo. `detalhe`: o que vem junto do rótulo, no mesmo tom apagado ("Pausada" e o motivo).
 */
export function PontoEstado({ tom, rotulo, pulsa, detalhe, className, ...dados }: {
  tom: TomLinha; rotulo: string; pulsa?: boolean; detalhe?: string | null; className?: string;
} & Record<`data-${string}`, string | undefined>) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 font-semibold", TEXTO_TOM[tom], className)} {...dados}>
      <span className={cn("w-2 h-2 shrink-0 rounded-full", PONTO_TOM[tom], pulsa && "ponto-pulsando")} aria-hidden data-ponto-estado data-pulsa={pulsa || undefined} />
      {rotulo}
      {detalhe && <>{" "}<span className="font-normal" data-detalhe-estado>{detalhe}</span></>}
    </span>
  );
}
