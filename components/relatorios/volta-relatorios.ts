"use client";

import { usePermissoes } from "@/components/providers/permissoes-provider";
import { URL_RELATORIOS } from "@/lib/financeiro/relatorios";
import { URL_RELATORIOS_OPERACIONAIS } from "@/lib/relatorios-operacional/abas";

/**
 * Para onde a volta do relatório leva. Giro ABC e Movimentações do estoque abrem também para quem não vê o financeiro (o
 * Supervisor): para ele, a lista é a de Relatórios do operacional. Sem nenhuma das duas, não há volta (null).
 */
export function useVoltaDosRelatorios(): string | null {
  const { role, permissoes, podeVer } = usePermissoes();
  if (!role && !permissoes) return URL_RELATORIOS; // fora do provedor (impressão, testes)
  if (podeVer("financeiro")) return URL_RELATORIOS;
  return podeVer("relatorios") ? URL_RELATORIOS_OPERACIONAIS : null;
}
