/** O local que já vem escolhido: o do cliente que só tem um ativo. Com nenhum ou com vários, quem escolhe é a pessoa. */
export function localUnicoAtivo(locais: readonly { id: string; ativo?: boolean | null }[]): string | null {
  const ativos = locais.filter((l) => l.ativo !== false);
  return ativos.length === 1 ? ativos[0].id : null;
}
