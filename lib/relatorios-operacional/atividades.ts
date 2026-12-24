/**
 * RELATÓRIOS › ATIVIDADES: em que cartão cada atividade entra. Puro (só monta filtros; sem banco).
 *
 * As situações são as da Linha do tempo e do Mapa (lib/operacao/situacao), com a PAUSADA separada: em andamento com uma
 * pausa aberta que não é impedimento (o almoço). O filtro do banco e `situacaoNoRelatorio` dizem a mesma coisa: o teste
 * confere cartão por cartão contra a regra.
 *
 * O dia de cada uma: a CONCLUÍDA, o da conclusão (como no Desempenho); a que já COMEÇOU, o do início; as demais, o do
 * agendamento. As PENDENTES (sem quem execute) são as de todo o período, como no Field.
 */
import type { Prisma } from "@prisma/client";
import { diaCivilDeChave, chaveDiaBR, inicioDiaBR } from "@/lib/fuso";
import { situacaoDaAtividade, ROTULO_SITUACAO, type AtividadeParaSituacao, type Situacao } from "@/lib/operacao/situacao";
import type { CartaoAtividades } from "./abas";

export type SituacaoRelatorio = Situacao | "PAUSADA";
export const ROTULO_SITUACAO_RELATORIO: Record<SituacaoRelatorio, string> = { ...ROTULO_SITUACAO, PAUSADA: "Pausada" };

/** A situação de uma atividade (a OS cancelada leva as atividades junto, como na Linha do tempo) */
export function situacaoNoRelatorio(a: AtividadeParaSituacao & { osCancelada: boolean }, agora: Date): SituacaoRelatorio {
  if (a.osCancelada) return "CANCELADA";
  const s = situacaoDaAtividade(a, agora);
  return s === "EM_ANDAMENTO" && (a.pausasAbertas ?? []).length > 0 ? "PAUSADA" : s;
}

export const CARTAO_DA_SITUACAO: Record<SituacaoRelatorio, CartaoAtividades> = {
  PENDENTE: "pendentes", AGENDADA: "agendadas", EM_DESLOCAMENTO: "deslocamento", EM_ANDAMENTO: "andamento",
  PAUSADA: "pausadas", IMPEDIDA: "impedidas", CONCLUIDA: "concluidas", CANCELADA: "canceladas",
};

export type Faixa = { gte?: Date; lt?: Date } | null;

const COM_EXECUTOR: Prisma.AtividadeOsWhereInput = { OR: [{ tecnicoId: { not: null } }, { tecnicosEquipe: { some: {} } }] };
const OS_VALE: Prisma.AtividadeOsWhereInput = { ordemServico: { status: { not: "CANCELADA" } } };

/** As que já começaram: o dia do início; sem ele, o do agendamento */
const comecouEm = (faixa: Faixa): Prisma.AtividadeOsWhereInput => (faixa ? { OR: [{ iniciadaEm: faixa }, { iniciadaEm: null, dataAgendada: faixa }] } : {});

/** O filtro de um cartão, sem os filtros da tela. `faixa` null = todo o período. */
export function whereCartao(cartao: CartaoAtividades, faixa: Faixa, agora: Date): Prisma.AtividadeOsWhereInput {
  const dia = diaCivilDeChave(chaveDiaBR(agora))!;
  const aCaminho: Prisma.AtividadeOsWhereInput = { avisosCliente: { some: { evento: "A_CAMINHO", dia }, none: { evento: "CHEGOU", dia } } };
  const agendada = faixa ? { dataAgendada: faixa } : {};
  const comecou = comecouEm(faixa);
  switch (cartao) {
    case "pendentes": return { AND: [OS_VALE, { status: "AGENDADA", tecnicoId: null, tecnicosEquipe: { none: {} } }] };
    case "agendadas": return { AND: [OS_VALE, { status: "AGENDADA", ...agendada }, COM_EXECUTOR, { NOT: aCaminho }] };
    case "deslocamento": return { AND: [OS_VALE, { status: "AGENDADA", ...agendada }, COM_EXECUTOR, aCaminho] };
    case "andamento": return { AND: [OS_VALE, { status: "EM_ANDAMENTO", pausas: { none: { fim: null } } }, comecou] };
    case "pausadas": return { AND: [OS_VALE, { status: "EM_ANDAMENTO" }, { pausas: { some: { fim: null } } }, { pausas: { none: { fim: null, impedimento: true } } }, comecou] };
    case "impedidas": return { AND: [OS_VALE, { status: "EM_ANDAMENTO", pausas: { some: { fim: null, impedimento: true } } }, comecou] };
    case "concluidas": return { AND: [OS_VALE, { status: "CONCLUIDA", ...(faixa && { concluidaEm: faixa }) }] };
    case "canceladas": return { AND: [{ OR: [{ status: "CANCELADA" }, { ordemServico: { status: "CANCELADA" } }] }, agendada] };
  }
}

/** Os cartões que têm período; a soma deles é o total da distribuição por tipo de OS (as Pendentes não têm período) */
export const CARTOES_DO_PERIODO = ["agendadas", "deslocamento", "andamento", "pausadas", "impedidas", "concluidas", "canceladas"] as const satisfies readonly CartaoAtividades[];
/**
 * Todas as desses cartões, num filtro só. Os que só diferem no detalhe (agendada ou a caminho; em andamento, pausada ou
 * impedida) entram juntos: sete condições soltas deixavam a consulta lenta em empresa grande.
 */
export function wherePeriodo(faixa: Faixa, agora: Date): Prisma.AtividadeOsWhereInput {
  const agendada = faixa ? { dataAgendada: faixa } : {};
  return { OR: [
    { AND: [OS_VALE, { status: "AGENDADA", ...agendada }, COM_EXECUTOR] },
    { AND: [OS_VALE, { status: "EM_ANDAMENTO" }, comecouEm(faixa)] },
    whereCartao("concluidas", faixa, agora),
    whereCartao("canceladas", faixa, agora),
  ] };
}

/**
 * As atividades de um colaborador: o responsável ou um dos demais. Quando o app informou quem estava, só os presentes
 * contam (lib/equipes/presentes › quemConta).
 */
export const whereColaborador = (tecnicoId: string): Prisma.AtividadeOsWhereInput => ({
  AND: [
    { OR: [{ tecnicoId }, { tecnicosEquipe: { some: { tecnicoId } } }] },
    { OR: [{ presentesEm: null }, { presentes: { none: {} } }, { presentes: { some: { tecnicoId } } }] },
  ],
});

/** As de qualquer um dos colaboradores do filtro; sem nenhum, todas */
export const whereColaboradores = (ids: readonly string[]): Prisma.AtividadeOsWhereInput => (ids.length ? { OR: ids.map(whereColaborador) } : {});

/** O ponto do gráfico ("AAAA-MM-DD" ou "AAAA-MM") como faixa de instantes no relógio de Brasília */
export function faixaDoPonto(em: string): { gte: Date; lt: Date } {
  const [a, m, d] = em.split("-").map(Number);
  return d ? { gte: inicioDiaBR(a, m - 1, d), lt: inicioDiaBR(a, m - 1, d + 1) } : { gte: inicioDiaBR(a, m - 1, 1), lt: inicioDiaBR(a, m, 1) };
}

/** A parte do ponto que está no período (o primeiro e o último mês do gráfico podem estar cortados) */
export function faixaCortada(em: string | null, faixa: Faixa): Faixa {
  if (!em) return faixa;
  const p = faixaDoPonto(em);
  return {
    gte: faixa?.gte && faixa.gte > p.gte ? faixa.gte : p.gte,
    lt: faixa?.lt && faixa.lt < p.lt ? faixa.lt : p.lt,
  };
}
