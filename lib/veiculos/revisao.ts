/**
 * Próxima revisão do veículo depois de registrar uma manutenção.
 *
 * O servidor (POST /api/veiculos/[id]/manutencoes) grava no veículo a próxima data e o próximo km informados na
 * manutenção; o que vier vazio mantém o valor atual. O formulário do veículo precisa da mesma regra: sem ela, o
 * "Salvar" do cadastro mandava os valores antigos e desfazia o que a manutenção acabou de gravar (auditoria 05/12, E1).
 */
export interface ProximaRevisaoForm {
  proximaRevisaoKm: string;
  proximaRevisaoData: string;
}

export function proximaRevisaoAposManutencao(
  atual: ProximaRevisaoForm,
  manutencao: { proximaKm?: string | null; proximaData?: string | null },
): ProximaRevisaoForm {
  const km = (manutencao.proximaKm ?? "").trim();
  const data = (manutencao.proximaData ?? "").trim();
  return {
    proximaRevisaoKm: km || atual.proximaRevisaoKm,
    proximaRevisaoData: data ? data.slice(0, 10) : atual.proximaRevisaoData,
  };
}
