import type { TipoAcao } from "@/lib/ia/acoes-token";
import type { Requisito } from "@/lib/ia/base";

/**
 * Frivo IA, Fases 5 e 6: o que cada ação pede de permissão (as mesmas da tela que grava). Quem prepara confere antes de
 * mostrar o cartão; o Confirmar (app/api/ia/acoes) confere de novo. `mostraValores`: o perfil técnico nunca recebe.
 */
export const REQUISITOS_ACAO: Record<TipoAcao, { exige: Requisito[]; mostraValores?: boolean }> = {
  criar_os: { exige: [["ordens", "criar"]] },
  agendar_visita: { exige: [["ordens", "editar"]] },
  criar_cobranca: { exige: [["financeiro", "contasReceber"]], mostraValores: true },
  gerar_os_pmoc: { exige: [["pmoc", "editar"]] },
  renovar_contrato: { exige: [["contratos", "editar"]], mostraValores: true },
  lembrete_cobranca: { exige: [["financeiro", "contasReceber"]], mostraValores: true },
  faturar_mes: { exige: [["financeiro", "medicoes"]], mostraValores: true },
};
