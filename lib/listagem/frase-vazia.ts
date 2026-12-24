/**
 * A frase da lista vazia SEM pesquisa nem filtro. A lista abre só com os ativos: se todos estão inativos, dizer "Nenhum
 * veículo cadastrado." é falso, e a pessoa cadastra de novo o que já existe. Aí a frase é "Nenhum veículo ativo.".
 */
export function fraseVazia(singular: string, { feminino, inativos }: { feminino?: boolean; inativos?: number }): string {
  const a = feminino ? "a" : "o";
  return `Nenhum${feminino ? "a" : ""} ${singular} ${inativos ? `ativ${a}` : `cadastrad${a}`}.`;
}
