/**
 * As visitas do cliente, como as colunas "Primeira visita", "Última visita" e "Total de visitas" do Field.
 * Uma visita é uma ATIVIDADE CONCLUÍDA de uma OS do cliente; o dia dela é o da conclusão (ou, nas concluídas antes de
 * a conclusão ter data, o dia agendado). Sem visita: as datas ficam vazias e o total é 0.
 */
export interface ResumoVisitas {
  primeira: Date | null;
  ultima: Date | null;
  total: number;
}

export const SEM_VISITAS: ResumoVisitas = { primeira: null, ultima: null, total: 0 };

export interface VisitaDoCliente {
  clienteId: string;
  concluidaEm: Date | null;
  dataAgendada: Date | null;
}

/** Junta as atividades concluídas por cliente. A atividade sem nenhuma data conta no total, mas não nas datas. */
export function visitasPorCliente(linhas: readonly VisitaDoCliente[]): Map<string, ResumoVisitas> {
  const mapa = new Map<string, ResumoVisitas>();
  for (const l of linhas) {
    const r = mapa.get(l.clienteId) ?? { primeira: null, ultima: null, total: 0 };
    r.total += 1;
    const dia = l.concluidaEm ?? l.dataAgendada;
    if (dia) {
      if (!r.primeira || dia < r.primeira) r.primeira = dia;
      if (!r.ultima || dia > r.ultima) r.ultima = dia;
    }
    mapa.set(l.clienteId, r);
  }
  return mapa;
}

/** As colunas de visita que ordenam a lista (calculadas: a ordem é feita depois de contar) */
export const ORDENS_DE_VISITA = ["primeiraVisita", "ultimaVisita", "visitas"] as const;
export type OrdemDeVisita = (typeof ORDENS_DE_VISITA)[number];

export function ehOrdemDeVisita(campo: string | null | undefined): campo is OrdemDeVisita {
  return !!campo && (ORDENS_DE_VISITA as readonly string[]).includes(campo);
}

/**
 * Ordena os ids pela coluna de visita. Quem não tem visita fica sempre no fim (nas duas direções), como o "-" do Field;
 * no empate, a ordem que veio (a do nome) decide.
 */
export function ordenarPorVisita(ids: readonly string[], visitas: Map<string, ResumoVisitas>, campo: OrdemDeVisita, direcao: "asc" | "desc"): string[] {
  const valor = (id: string): number | null => {
    const v = visitas.get(id);
    if (campo === "visitas") return v?.total ?? 0;
    const d = campo === "primeiraVisita" ? v?.primeira : v?.ultima;
    return d ? d.getTime() : null;
  };
  return ordenarPorValor(ids, valor, direcao);
}

/** Ordena os ids pela média de avaliação. Quem não tem nota fica no fim nas duas direções; no empate, a ordem que veio. */
export function ordenarPorAvaliacao(ids: readonly string[], medias: ReadonlyMap<string, { media: number | null }>, direcao: "asc" | "desc"): string[] {
  return ordenarPorValor(ids, (id) => medias.get(id)?.media ?? null, direcao);
}

function ordenarPorValor(ids: readonly string[], valor: (id: string) => number | null, direcao: "asc" | "desc"): string[] {
  const sinal = direcao === "asc" ? 1 : -1;
  return ids
    .map((id, i) => ({ id, i, v: valor(id) }))
    .sort((a, b) => {
      if (a.v == null && b.v == null) return a.i - b.i;
      if (a.v == null) return 1;
      if (b.v == null) return -1;
      return a.v === b.v ? a.i - b.i : (a.v - b.v) * sinal;
    })
    .map((x) => x.id);
}
