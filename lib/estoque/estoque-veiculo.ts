/**
 * CONTROLE DE ESTOQUE DO VEÍCULO: a decisão num lugar só (A17, materiais no Concluir).
 *
 * Ligado: o material que o técnico lança no app baixa do estoque ao sincronizar (SAIDA de origem OS no estoque geral,
 * com o veículo em movimentacoes_estoque.local_id; o separado para a OS vira o consumo da separação) e o app mostra o
 * saldo ("vai ficar negativo") ao escolher o material. Desligado: o material fica registrado na OS (quem, quanto, em
 * qual equipamento), mas nada baixa, nada é reservado/consumido pela separação e o app não mostra saldo nem aviso.
 *
 * Onde se configura: Configurações › Conferência e estoque do veículo › "Controlar estoque do veículo" (configuracoes.controlar_estoque_veiculo,
 * lida em lib/estoque/veiculo). Padrão de fábrica: DESLIGADO. A baixa (lib/execucao/materiais-campo), o catálogo do app
 * (saldo) e o separado da OS (aviso) só perguntam para esta função.
 */
import { controlaEstoqueVeiculo } from "@/lib/estoque/veiculo";

/** Padrão de fábrica para empresa nova (e para empresa sem configuração gravada) */
export const ESTOQUE_VEICULO_PADRAO = false;

/** A empresa controla o estoque do veículo? (a baixa do material do app e o aviso de saldo dependem disto) */
export async function controlaEstoqueDoVeiculo(empresaId: string): Promise<boolean> {
  return controlaEstoqueVeiculo(empresaId);
}
