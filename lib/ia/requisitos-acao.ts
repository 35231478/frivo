import type { TipoAcao } from "@/lib/ia/acoes-token";
import type { Requisito } from "@/lib/ia/base";

/**
 * Frivo IA, Fases 5 e 6: o que cada ação pede de permissão (as mesmas da tela que grava). Quem prepara confere antes de
 * mostrar o cartão; o Confirmar (app/api/ia/acoes) confere de novo. `mostraValores`: o perfil técnico nunca recebe.
 */
export const REQUISITOS_ACAO: Record<TipoAcao, { exige: Requisito[]; exigeUma?: Requisito[]; mostraValores?: boolean }> = {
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
  avisar_atraso: { exige: [["ordens", "editar"]] },
  aceitar_chamado: { exige: [["ordens", "editar"]] },
  separar_material: { exige: [["estoque", "separar"]] },
  enviar_orcamento: { exige: [["orcamentos", "editar"]], mostraValores: true },
  comentar_os: { exige: [["ordens", "editar"]] },
  despesa_os: { exige: [["ordens", "editar"]] },
  novo_orcamento: { exige: [["orcamentos", "criar"]], mostraValores: true },
  aprovar_orcamento: { exige: [["orcamentos", "aprovar"]], mostraValores: true },
  os_do_orcamento: { exige: [["orcamentos", "visualizar"], ["ordens", "criar"]] },
  faturar_os: { exige: [["financeiro", "medicoes"]], mostraValores: true },
  novo_cliente: { exige: [["clientes", "criar"]] },
  novo_local: { exige: [["clientes", "editar"]] },
  novo_equipamento: { exige: [["equipamentos", "criar"]] },
  // O local num cliente que já existe e os equipamentos pedem também a permissão de cada um (executar-conjunto)
  novo_conjunto: { exige: [["clientes", "criar"]] },
  transferir: { exige: [["financeiro", "fluxoCaixa"]], mostraValores: true },
  importar_extrato: { exige: [["financeiro", "fluxoCaixa"], ["financeiro", "conciliar"]], mostraValores: true },
  conciliar: { exige: [["financeiro", "fluxoCaixa"], ["financeiro", "conciliar"]], mostraValores: true },
  lancar_extrato: { exige: [["financeiro", "fluxoCaixa"], ["financeiro", "conciliar"]], mostraValores: true },
  desfazer_conciliacao: { exige: [["financeiro", "fluxoCaixa"], ["financeiro", "conciliar"]], mostraValores: true },
  gerar_boleto: { exige: [["financeiro", "contasReceber"]], mostraValores: true },
  enviar_boleto: { exige: [["financeiro", "contasReceber"]], mostraValores: true },
  emitir_nota: { exige: [["financeiro", "fiscal"]], mostraValores: true },
  renegociar: { exige: [["financeiro", "perdas"]], mostraValores: true },
  trocar_conta_pagar: { exige: [["financeiro", "fluxoCaixa"]], mostraValores: true },
  trocar_conta_receber: { exige: [["financeiro", "contasReceber"]], mostraValores: true },
  excluir_pagar: { exige: [["financeiro", "fluxoCaixa"]], mostraValores: true },
  excluir_receber: { exige: [["financeiro", "contasReceber"]], mostraValores: true },
  anexar_pagar: { exige: [["financeiro", "fluxoCaixa"]], mostraValores: true },
  anexar_receber: { exige: [["financeiro", "contasReceber"]], mostraValores: true },
  enviar_contador: { exige: [["financeiro", "visualizar"], ["configuracoes", "gerenciar"]], mostraValores: true },
  // A porta do Solicitar compra: Compras, ou quem edita a OS. Sem OS, só Compras (conferido no cartão e na rota)
  pedir_compra: { exige: [], exigeUma: [["compras", "gerenciar"], ["ordens", "editar"]] },
  // Concluir pede uma das duas, como na tela; cada outro passo tem a permissão dele, conferida no cartão, no Confirmar e na rota
  fechar_os: { exige: [["ordens", "visualizar"]], exigeUma: [["ordens", "editar"], ["ordens", "concluir"]], mostraValores: true },
};
