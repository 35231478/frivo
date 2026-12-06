/**
 * CONTROLE DE ESTOQUE DO VEÍCULO — a decisão num lugar só (A17, materiais no Concluir).
 *
 * Ligado: o material que o técnico lança no app baixa do estoque ao sincronizar (SAIDA de origem OS no estoque geral,
 * com o veículo em movimentacoes_estoque.local_id; o separado para a OS vira o consumo da separação) e o app mostra o
 * saldo ("vai ficar negativo") ao escolher o material. Desligado: o material fica registrado na OS (quem, quanto, em
 * qual equipamento), mas nada baixa, nada é reservado/consumido pela separação e o app não mostra saldo nem aviso.
 *
 * Padrão de fábrica: DESLIGADO. A configuração por empresa ("controle de estoque do veículo") é criada pela sessão
 * Escritório e AINDA NÃO existe no banco. Quando existir, é AQUI que ela entra: ler a coluna da empresa em
 * `configuracoes` (ex.: `prisma.configuracao.findUnique({ where: { empresaId }, select: { <coluna>: true } })`) e
 * devolver o valor dela; sem configuração gravada, o padrão de fábrica (false). Ninguém mais decide isso: a baixa
 * (lib/execucao/materiais-campo), o catálogo do app (saldo) e o separado da OS (aviso) só perguntam para esta função.
 */

/** Padrão de fábrica para empresa nova (e para todas, até a configuração existir) */
export const ESTOQUE_VEICULO_PADRAO = false;

/** A empresa controla o estoque do veículo? (a baixa do material do app e o aviso de saldo dependem disto) */
export async function controlaEstoqueDoVeiculo(empresaId: string): Promise<boolean> {
  void empresaId; // a configuração por empresa entra aqui quando a sessão Escritório criar a coluna
  return ESTOQUE_VEICULO_PADRAO;
}
