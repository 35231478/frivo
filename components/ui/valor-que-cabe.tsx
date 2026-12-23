import type { ReactNode } from "react";
import { tamanhoQueCabe } from "@/lib/ui/valor-que-cabe";

/** Um valor numa linha só, no tamanho de quem o envolve ou no maior que cabe no cartão (lib/ui/valor-que-cabe.ts) */
export function ValorQueCabe({ texto, children }: { /** O valor como aparece ("R$ 1.234,56") */ texto: string; children?: ReactNode }) {
  return (
    <span className="block [container-type:inline-size]" data-valor-que-cabe>
      <span className="block whitespace-nowrap" style={{ fontSize: tamanhoQueCabe(texto) }}>{children ?? texto}</span>
    </span>
  );
}
