"use client";

import { useEffect, useState } from "react";
import { inputFiltro } from "@/components/listagem/barra-filtros";

/** Um filtro digitado (o número da nota, da venda…): aplica no Enter ou ao sair do campo; vazio tira o filtro */
export function FiltroTexto({ valor, rotulo, aoAplicar }: { valor: string; rotulo: string; aoAplicar: (v: string | null) => void }) {
  const [texto, setTexto] = useState(valor);
  useEffect(() => setTexto(valor), [valor]);
  const aplicar = () => { const v = texto.trim(); if (v !== valor) aoAplicar(v || null); };
  return (
    <input value={texto} onChange={(e) => setTexto(e.target.value)} onBlur={aplicar} aria-label={rotulo} data-filtro-texto={rotulo}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); aplicar(); } }} maxLength={60} className={inputFiltro(valor)} />
  );
}
