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
  criar_despesa: { exige: [["financeiro", "fluxoCaixa"]], mostraValores: true },
  baixar_pagar: { exige: [["financeiro", "fluxoCaixa"]], mostraValores: true },
  baixar_receber: { exige: [["financeiro", "contasReceber"]], mostraValores: true },
  estornar_pagar: { exige: [["financeiro", "fluxoCaixa"]], mostraValores: true },
  estornar_receber: { exige: [["financeiro", "contasReceber"]], mostraValores: true },
  vencimento_pagar: { exige: [["financeiro", "fluxoCaixa"]], mostraValores: true },
  vencimento_receber: { exige: [["financeiro", "contasReceber"]], mostraValores: true },
  trocar_tecnico: { exige: [["ordens", "editar"]] },
  nova_visita: { exige: [["ordens", "editar"]] },
  cancelar_visita: { exige: [["ordens", "editar"]] },
  ajustar_os: { exige: [["ordens", "editar"]] },
  comentar_os: { exige: [["ordens", "editar"]] },
  despesa_os: { exige: [["ordens", "editar"]] },
  novo_orcamento: { exige: [["orcamentos", "criar"]], mostraValores: true },
  aprovar_orcamento: { exige: [["orcamentos", "aprovar"]], mostraValores: true },
  os_do_orcamento: { exige: [["orcamentos", "visualizar"], ["ordens", "criar"]] },
  faturar_os: { exige: [["financeiro", "medicoes"]], mostraValores: true },
  novo_cliente: { exige: [["clientes", "criar"]] },
  novo_local: { exige: [["clientes", "editar"]] },
  novo_equipamento: { exige: [["equipamentos", "criar"]] },
};
