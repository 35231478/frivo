"use client";

import { useEffect, useState } from "react";
import { textoCompetencia } from "@/lib/contratos/reajuste";
import type { Acumulado } from "@/lib/contratos/indice-reajuste";

/**
 * O acumulado dos últimos 12 meses publicados do índice (Banco Central), para sugerir o percentual do reajuste: na
 * janela "Informar percentual" (Reajustes) e no "Renovar contrato". `chave` muda = consulta de novo; vazia = não consulta.
 * `aoChegar` recebe o percentual quando ele é maior que zero: o negativo diminui o valor e só entra digitado. Devolve a dica do campo.
 */
export function useAcumuladoDoIndice(indice: string, chave: string, aoChegar: (percentual: number) => void): string | undefined {
  const [sugestao, setSugestao] = useState<Acumulado | "buscando" | "falhou" | null>(null);
  useEffect(() => {
    if (!chave || indice === "PERCENTUAL_FIXO") { setSugestao(null); return; }
    let vivo = true;
    setSugestao("buscando");
    fetch(`/api/contratos/reajustes/indice?indice=${indice}`).then(async (r) => {
      const a = r.ok ? ((await r.json()) as Acumulado) : null;
      if (!vivo) return;
      setSugestao(a ?? "falhou");
      if (a && a.percentual > 0) aoChegar(a.percentual);
    }).catch(() => { if (vivo) setSugestao("falhou"); });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, indice]);

  if (!sugestao) return undefined;
  if (sugestao === "buscando") return "Consultando o Banco Central…";
  if (sugestao === "falhou") return "O Banco Central não respondeu. Digite o percentual.";
  return `Acumulado de ${textoCompetencia(sugestao.de)} a ${textoCompetencia(sugestao.ate)}: ${sugestao.percentual.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}% (Banco Central).${sugestao.percentual < 0 ? " Índice negativo: digite o percentual para reduzir o valor ou dispense o reajuste." : sugestao.percentual === 0 ? " Sem aumento: dispense o reajuste." : ""}`;
}
