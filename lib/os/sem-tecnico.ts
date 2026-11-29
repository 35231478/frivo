/**
 * OS SEM TÉCNICO — a regra única (painel de pendências, sino e o filtro /ordens?tecnico=sem).
 *
 * Conta a OS em aberto que alguém precisa atribuir:
 *  - com atividade em aberto (agendada ou em andamento) sem técnico; ou
 *  - ainda sem nenhuma atividade (a cancelada não conta).
 * A OS com todas as atividades concluídas não entra: ela espera o fechamento, não um técnico.
 * O técnico da atividade é o responsável (`tecnicoId`); a equipe sempre tem um responsável.
 * A OS do cronograma do PMOC só entra do mês dela em diante (a do mês corrente e as atrasadas): PMOC B-1.
 */
import { STATUS_FINAIS_OS } from "@/lib/os/prazo-execucao";
import { inicioMesBR } from "@/lib/fuso";

/** Atividade que ainda vai acontecer ou está acontecendo */
export const ATIVIDADE_EM_ABERTO = ["AGENDADA", "EM_ANDAMENTO"] as const;

/** O valor do filtro na URL da lista de OS (`?tecnico=sem`) */
export const FILTRO_SEM_TECNICO = "sem";

export function whereOsSemTecnico(agora: Date = new Date()) {
  return {
    status: { notIn: [...STATUS_FINAIS_OS] },
    OR: [
      { atividades: { some: { status: { in: [...ATIVIDADE_EM_ABERTO] }, tecnicoId: null } } },
      { atividades: { none: { status: { not: "CANCELADA" as const } } } },
    ],
    // PMOC B-1: a OS gerada pelo cronograma do PMOC só conta a partir do MÊS em que acontece (a do mês corrente e as
    // atrasadas). Publicar um plano de 12 meses não enche o sino com o ano inteiro.
    AND: [{ OR: [{ pmocExecucoes: { none: {} } }, { atividades: { some: { status: { in: [...ATIVIDADE_EM_ABERTO] }, dataAgendada: { lt: inicioMesBR(agora, 1) } } } }] }],
  };
}
