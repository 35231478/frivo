/**
 * VO-42 (varredura de 22/12): a "próxima revisão" do veículo vem da manutenção MAIS RECENTE que a informa.
 * Antes, todo registro novo gravava a próxima revisão (uma manutenção antiga, lançada depois, voltava a revisão para uma
 * data já passada) e excluir a manutenção deixava no veículo a revisão que veio dela.
 */
type Manut = { id: string; dataRealizacao: Date; criadoEm: Date; proximaData: Date | null; proximaKm: number | null };

/** A manutenção que manda na próxima revisão: a de realização mais recente (empate: a lançada por último) que informa data ou km */
export function manutencaoQueDefine<T extends Manut>(lista: readonly T[]): T | null {
  const com = lista.filter((m) => m.proximaData || m.proximaKm != null);
  if (!com.length) return null;
  return [...com].sort((a, b) => b.dataRealizacao.getTime() - a.dataRealizacao.getTime() || b.criadoEm.getTime() - a.criadoEm.getTime())[0];
}

const mesmaData = (a: Date | null, b: Date | null) => (a?.getTime() ?? null) === (b?.getTime() ?? null);

/**
 * Depois de excluir `removida`: se a revisão do veículo era a dela, passa para a da manutenção que define agora (ou
 * fica vazia, campo a campo, quando nenhuma informa). Revisão digitada no cadastro do veículo, diferente, não muda.
 */
export function revisaoDepoisDeExcluir(
  veiculo: { proximaRevisaoData: Date | null; proximaRevisaoKm: number | null },
  removida: Pick<Manut, "proximaData" | "proximaKm">,
  restantes: readonly Manut[],
): { proximaRevisaoData?: Date | null; proximaRevisaoKm?: number | null } {
  const define = manutencaoQueDefine(restantes);
  const out: { proximaRevisaoData?: Date | null; proximaRevisaoKm?: number | null } = {};
  if (removida.proximaData && mesmaData(veiculo.proximaRevisaoData, removida.proximaData)) out.proximaRevisaoData = define?.proximaData ?? null;
  if (removida.proximaKm != null && veiculo.proximaRevisaoKm === removida.proximaKm) out.proximaRevisaoKm = define?.proximaKm ?? null;
  return out;
}
