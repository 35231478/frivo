/**
 * PMOC B-1 — QUEM EXECUTA as OS do cronograma (regras puras; o servidor está em lib/pmoc-executor-server).
 *
 * O plano tem um técnico OU uma equipe padrão (opcional). O item do cronograma pode trocar por outro técnico ou
 * outra equipe. Sem nada nos dois, a OS nasce sem técnico, como sempre foi.
 */

export interface Executor { tecnicoId: string | null; equipeId: string | null }
export type OrigemExecutor = "ITEM" | "PLANO";

/** Um OU outro: os dois juntos é dado inválido (a tela e as rotas não deixam) */
export function executorValido(e: Partial<Executor>): boolean {
  return !(e.tecnicoId && e.equipeId);
}

/** O executor do item: o dele, se tiver; senão, o padrão do plano; senão, ninguém */
export function executorDoItem(
  item: Partial<Executor>,
  plano: { tecnicoPadraoId?: string | null; equipePadraoId?: string | null },
): (Executor & { origem: OrigemExecutor }) | null {
  if (item.tecnicoId || item.equipeId) return { tecnicoId: item.tecnicoId ?? null, equipeId: item.tecnicoId ? null : item.equipeId ?? null, origem: "ITEM" };
  if (plano.tecnicoPadraoId || plano.equipePadraoId) {
    return { tecnicoId: plano.tecnicoPadraoId ?? null, equipeId: plano.tecnicoPadraoId ? null : plano.equipePadraoId ?? null, origem: "PLANO" };
  }
  return null;
}

/**
 * Os membros da equipe que entram na OS: ativos e com competência no tipo de OS. O responsável é o líder, quando ele
 * está entre os aptos; senão, o primeiro por nome. Nenhum apto = ninguém (a OS fica sem técnico e o histórico diz).
 */
export function composicaoDaEquipe(
  equipe: { liderId: string | null; membros: { id: string; nome: string; ativo: boolean; competente: boolean }[] },
): { responsavel: string; outros: string[] } | null {
  const aptos = equipe.membros.filter((m) => m.ativo && m.competente).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  if (!aptos.length) return null;
  const responsavel = aptos.some((m) => m.id === equipe.liderId) ? equipe.liderId! : aptos[0].id;
  return { responsavel, outros: aptos.map((m) => m.id).filter((id) => id !== responsavel) };
}
