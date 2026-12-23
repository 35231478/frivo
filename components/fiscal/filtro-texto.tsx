"use client";

import { inputFiltro } from "@/components/listagem/barra-filtros";

/** Um filtro digitado (o número da nota, da venda…) no painel Mais filtros: vai para o rascunho; o Enter ou o Aplicar filtros grava */
export function FiltroTexto({ valor, rotulo, aoAplicar }: { valor: string; rotulo: string; aoAplicar: (v: string | null) => void }) {
  return (
    <input value={valor} onChange={(e) => aoAplicar(e.target.value || null)} aria-label={rotulo} data-filtro-texto={rotulo}
      maxLength={60} className={inputFiltro(valor)} />
  );
}
