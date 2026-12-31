/**
 * PMOC B-1 — QUEM EXECUTA as OS do cronograma (regras puras; o servidor está em lib/pmoc-executor-server).
 *
 * O plano tem um técnico OU uma equipe padrão (opcional). O item do cronograma pode trocar por outro técnico ou
 * outra equipe. Com os dois em branco, vale a Equipe da preventiva do contrato ligado ao plano (30/12), lida na hora: o
 * valor não é copiado para o plano, então trocar no contrato troca em todos os planos e locais sem executor próprio. Sem
 * nada nos três, a OS nasce sem técnico, como sempre foi.
 * A reserva do contrato (31/12) só acompanha a equipe do contrato: entra quando ela não pode (inativa ou sem ninguém apto).
 */

export interface Executor { tecnicoId: string | null; equipeId: string | null }
/** Quem executa e, quando vem do contrato, quem entra se ele não puder */
export type ExecutorComReserva = Executor & { reserva?: Executor | null };
export type OrigemExecutor = "ITEM" | "PLANO" | "CONTRATO";

/** A Equipe da preventiva do contrato e a reserva: em cada uma, uma equipe OU um colaborador */
export interface EquipeDoContrato {
  tecnicoPreventivaId?: string | null; equipePreventivaId?: string | null;
  tecnicoReservaId?: string | null; equipeReservaId?: string | null;
}

/** A reserva do contrato, ou null */
export const reservaDoContrato = (c: EquipeDoContrato | null | undefined): Executor | null =>
  (c?.tecnicoReservaId ? { tecnicoId: c.tecnicoReservaId, equipeId: null } : c?.equipeReservaId ? { tecnicoId: null, equipeId: c.equipeReservaId } : null);

/** O tipo de OS com "Usar a equipe do contrato" desligado não herda. Vazio = ligado: o tipo está num cronograma */
export const contratoNoTipo = <C extends EquipeDoContrato>(contrato: C | null | undefined, tipo: { usarEquipeContrato?: boolean | null } | null | undefined): C | null =>
  (tipo?.usarEquipeContrato === false ? null : contrato ?? null);

/** Um OU outro: os dois juntos é dado inválido (a tela e as rotas não deixam) */
export function executorValido(e: Partial<Executor>): boolean {
  return !(e.tecnicoId && e.equipeId);
}

/** O executor do item: o dele, se tiver; senão, o padrão do plano; senão, a equipe do contrato; senão, ninguém */
export function executorDoItem(
  item: Partial<Executor>,
  plano: { tecnicoPadraoId?: string | null; equipePadraoId?: string | null },
  contrato?: EquipeDoContrato | null,
): (ExecutorComReserva & { origem: OrigemExecutor }) | null {
  if (item.tecnicoId || item.equipeId) return { tecnicoId: item.tecnicoId ?? null, equipeId: item.tecnicoId ? null : item.equipeId ?? null, origem: "ITEM" };
  if (plano.tecnicoPadraoId || plano.equipePadraoId) {
    return { tecnicoId: plano.tecnicoPadraoId ?? null, equipeId: plano.tecnicoPadraoId ? null : plano.equipePadraoId ?? null, origem: "PLANO" };
  }
  if (contrato?.tecnicoPreventivaId || contrato?.equipePreventivaId) {
    const reserva = reservaDoContrato(contrato);
    return { tecnicoId: contrato.tecnicoPreventivaId ?? null, equipeId: contrato.tecnicoPreventivaId ? null : contrato.equipePreventivaId ?? null, ...(reserva && { reserva }), origem: "CONTRATO" };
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
