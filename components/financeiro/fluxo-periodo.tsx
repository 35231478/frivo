"use client";

import { useRouter } from "next/navigation";
import { BarraPeriodo } from "@/components/listagem/periodo-cards";
import { hrefFluxoCaixa, type AbaFluxo } from "@/lib/financeiro/fluxo-caixa";
import type { PeriodoTela } from "@/lib/periodo";

/**
 * FIN-15: o mês do Fluxo de caixa no mesmo seletor ‹ mês › das outras telas (antes, select de mês, campo de ano e
 * botão "Ver"). A página é do servidor: a troca de mês vai para a URL, guardando a aba.
 */
export function FluxoPeriodo({ periodo, aba }: { periodo: PeriodoTela; aba: AbaFluxo }) {
  const router = useRouter();
  const navegar = (m: Record<string, string | null>) => {
    const [ano, mes] = (m.mes ?? "").split("-").map(Number);
    if (ano && mes) router.push(hrefFluxoCaixa(aba, mes, ano));
  };
  return (
    <BarraPeriodo rotulo="Mês" periodo={periodo} navegar={navegar} somenteMes
      dica={aba === "realizado" ? "Pela data de cada recebimento e de cada pagamento." : "Pela data de vencimento das contas."} />
  );
}
