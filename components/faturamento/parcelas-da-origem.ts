"use client";

import { useEffect } from "react";
import { MAX_PARCELAS } from "@/lib/financeiro/parcelas";

/** À vista ou em até 48 parcelas mensais: o mesmo limite do orçamento e do servidor (MAX_PARCELAS) */
export const OPCOES_PARCELAS_FATURAR = Array.from({ length: MAX_PARCELAS }, (_, i) => i + 1);

/**
 * O "Faturar" da OS abre com as parcelas do orçamento que a gerou (o orçamento já passa `parcelasIniciais`).
 * Só preenche enquanto a pessoa não escolheu outra coisa (o valor ainda é "À vista").
 */
export function useParcelasDaOrigem(p: { url: string; origem: string; parcelasIniciais?: number | null; aplicar: (fn: (atual: number) => number) => void;
  /** O orçamento de origem tem entrada: o texto dela vira a primeira opção, já escolhida */
  aoTerEntrada?: (texto: string) => void;
}) {
  const { url, origem, parcelasIniciais, aplicar, aoTerEntrada } = p;
  useEffect(() => {
    if (parcelasIniciais !== undefined || origem !== "OS" || !/\/faturar$/.test(url)) return;
    let vivo = true;
    fetch(url.replace(/\/faturar$/, "/condicao-pagamento"))
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (vivo && d?.entrada) { aoTerEntrada?.(String(d.entrada)); return; }
        const n = Number(d?.parcelas); if (vivo && n > 1) aplicar((atual) => (atual === 1 ? n : atual));
      })
      .catch(() => {});
    return () => { vivo = false; };
  }, [url, origem, parcelasIniciais, aplicar, aoTerEntrada]);
}
