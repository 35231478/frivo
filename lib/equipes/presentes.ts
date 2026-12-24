/**
 * A9 (DUPLA E EQUIPES): QUEM CONTA numa atividade. Puro (sem Prisma): serve ao servidor, ao escritório e aos testes.
 *
 * A atividade vai para todos os técnicos escolhidos (o responsável + `tecnicosEquipe`, a união dos membros de todas as
 * equipes escolhidas). No app, quem está com o celular informa UMA vez "Quem está com você hoje?" (a equipe já
 * marcada); dali em diante as horas, o "Executado por", o desempenho e a comissão contam SÓ os presentes. Sem a
 * informação (atividades antigas, a empresa que não pergunta, atividade de uma pessoa só), contam todos, como sempre.
 * Os presentes nunca ficam vazios: quem informa está presente, e uma lista que não cruza com a atividade vale "todos".
 */

export interface AtividadeComPresentes {
  tecnicoId: string | null;
  tecnicosEquipe: readonly { tecnicoId: string }[];
  /** Quando o app informou os presentes (vazio = não informado) */
  presentesEm?: Date | string | null;
  presentes?: readonly { tecnicoId: string }[];
}

/** O `select` do Prisma para ler quem conta (junto do responsável e dos demais) */
export const SELECT_QUEM_CONTA = {
  tecnicoId: true,
  tecnicosEquipe: { select: { tecnicoId: true } },
  presentesEm: true,
  presentes: { select: { tecnicoId: true } },
} as const;

/** Todos os técnicos escolhidos para a atividade: o responsável primeiro, sem repetir */
export function tecnicosDaAtividade(a: Pick<AtividadeComPresentes, "tecnicoId" | "tecnicosEquipe">): string[] {
  return [...new Set([a.tecnicoId, ...a.tecnicosEquipe.map((t) => t.tecnicoId)].filter((x): x is string => !!x))];
}

/** Os presentes foram informados (e valem) nesta atividade? */
export function presentesInformados(a: AtividadeComPresentes): boolean {
  if (!a.presentesEm || !a.presentes?.length) return false;
  const escolhidos = new Set(tecnicosDaAtividade(a));
  return a.presentes.some((p) => escolhidos.has(p.tecnicoId));
}

/**
 * Quem CONTA na atividade: os presentes informados (na ordem da atividade, o responsável primeiro) ou, sem a
 * informação, todos os escolhidos.
 */
export function quemConta(a: AtividadeComPresentes): string[] {
  const todos = tecnicosDaAtividade(a);
  if (!presentesInformados(a)) return todos;
  const presentes = new Set(a.presentes!.map((p) => p.tecnicoId));
  return todos.filter((t) => presentes.has(t));
}

/** Os escolhidos que NÃO estavam (informado pelo app) */
export function ausentes(a: AtividadeComPresentes): string[] {
  if (!presentesInformados(a)) return [];
  const contam = new Set(quemConta(a));
  return tecnicosDaAtividade(a).filter((t) => !contam.has(t));
}

/** O app pergunta nesta atividade? Só com a opção ligada e mais de um técnico escolhido */
export function perguntaPresentes(a: Pick<AtividadeComPresentes, "tecnicoId" | "tecnicosEquipe">, ligada: boolean): boolean {
  return ligada && tecnicosDaAtividade(a).length > 1;
}

/** O que o app e o escritório mostram: se pergunta, se já foi informado, e cada pessoa da atividade */
export interface RetratoPresentes {
  /** A empresa pergunta e a atividade tem duas pessoas ou mais */
  perguntar: boolean;
  /** Já informado (por quem e quando) */
  informado: boolean;
  informadoEm: string | null;
  informadoPor: string | null;
  /**
   * As pessoas da atividade (o responsável primeiro); `presente` = conta (sem informação, todos contam). `horas`: as
   * horas da atividade concluída que valem para a pessoa (sem dobrar com outra atividade no mesmo período); null
   * para quem não estava ou com a atividade ainda aberta
   */
  pessoas: { id: string; nome: string; responsavel: boolean; presente: boolean; horas: number | null }[];
  /** Só no app: o técnico do aparelho, quando é da atividade (fica sempre marcado) */
  eu?: string | null;
}

/**
 * O app mostra a pergunta AGORA? Uma vez só: nem depois de informado, nem com a resposta ainda na fila do aparelho (a
 * recusada não conta: o escritório mudou a equipe, por exemplo, e a pergunta volta). Atividade encerrada não pergunta.
 */
export function perguntaNoApp(
  p: RetratoPresentes, atividade: { id: string; status: string },
  fila: readonly { tipo: string; atividadeId: string; estado: string }[],
): boolean {
  if (!p.perguntar || p.informado || p.pessoas.length < 2) return false;
  if (atividade.status === "CONCLUIDA" || atividade.status === "CANCELADA") return false;
  return !fila.some((o) => o.tipo === "presentes" && o.atividadeId === atividade.id && o.estado !== "erro");
}

/** 23/12: os colegas que estão nesta atividade (o primeiro nome), além de quem está com o aparelho */
export function colegasJuntos(p: Pick<RetratoPresentes, "pessoas" | "informado"> & { eu?: string | null } | null | undefined): string[] {
  if (!p?.eu) return [];
  return p.pessoas.filter((t) => t.id !== p.eu && (!p.informado || t.presente)).map((t) => t.nome.trim().split(/\s+/)[0]).filter(Boolean);
}

export const MSG_PRESENTES_DESLIGADO = "A empresa não pergunta quem está junto na atividade (Configurações › Equipe de campo › App do colaborador).";
export const MSG_PRESENTES_FORA = "Só os técnicos desta atividade podem ser marcados como presentes.";
export const MSG_PRESENTES_ENCERRADA = "A atividade já foi concluída: a correção dos presentes é pelo escritório.";
export const MSG_PRESENTES_CANCELADA = "A atividade foi cancelada.";
export const MSG_PRESENTES_VAZIO = "Marque pelo menos uma pessoa.";

/**
 * Normaliza o pedido: só quem é da atividade, sem repetir, e quem informa (o técnico do celular, quando é da
 * atividade) sempre entra. Devolve o erro em texto quando algum id não é da atividade ou a lista fica vazia.
 */
export function normalizarPresentes(
  a: Pick<AtividadeComPresentes, "tecnicoId" | "tecnicosEquipe">, pedido: readonly string[], quemInforma: string | null,
): { ok: true; tecnicoIds: string[] } | { ok: false; erro: string } {
  const todos = tecnicosDaAtividade(a);
  const escolhidos = new Set(todos);
  const ids = [...new Set(pedido.filter(Boolean))];
  if (ids.some((id) => !escolhidos.has(id))) return { ok: false, erro: MSG_PRESENTES_FORA };
  const marcados = new Set(ids);
  if (quemInforma && escolhidos.has(quemInforma)) marcados.add(quemInforma);
  const tecnicoIds = todos.filter((t) => marcados.has(t));
  if (!tecnicoIds.length) return { ok: false, erro: MSG_PRESENTES_VAZIO };
  return { ok: true, tecnicoIds };
}
