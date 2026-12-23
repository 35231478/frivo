"use client";

import { useState } from "react";
import { LOTE, quantosMostrar, textoDoLote, textoVerMais } from "@/lib/listagem/em-lotes";
import { cn } from "@/lib/utils";

/**
 * Mostra a lista longa em lotes. `chave` é o que filtra a lista (busca, filtro): quando muda, volta ao primeiro lote.
 * `garantir`: a posição de um item que precisa aparecer (o selecionado, o que o link pediu).
 */
export function useLotes(total: number, chave = "", { tamanho = LOTE, garantir = -1 }: { tamanho?: number; garantir?: number } = {}) {
  const [estado, setEstado] = useState({ chave, lotes: 1 });
  const lotes = Math.max(estado.chave === chave ? estado.lotes : 1, Math.ceil((garantir + 1) / tamanho));
  const mostrados = quantosMostrar(total, lotes, tamanho);
  return { mostrados, total, tamanho, mais: () => setEstado({ chave, lotes: lotes + 1 }) };
}

/** "Mostrando 25 de 200" e o botão "Ver mais 25"; some quando a lista inteira já aparece */
export function VerMaisLote({ mostrados, total, tamanho, mais, className }: ReturnType<typeof useLotes> & { className?: string }) {
  if (mostrados >= total) return null;
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-2", className)} data-ver-mais-lote>
      <span className="text-xs text-ink-muted tabular-nums" aria-live="polite">{textoDoLote(mostrados, total)}</span>
      <button type="button" onClick={mais} className="btn-secondary touch-target" data-ver-mais>{textoVerMais(mostrados, total, tamanho)}</button>
    </div>
  );
}
