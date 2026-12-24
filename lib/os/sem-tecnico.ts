/**
 * OS SEM TÉCNICO — a regra única (painel de pendências, sino e o filtro /ordens?tecnico=sem).
 *
 * Conta a OS em aberto que alguém precisa atribuir:
 *  - com atividade em aberto (agendada ou em andamento) sem técnico;
 *  - ainda sem nenhuma atividade (a cancelada não conta); ou
 *  - com atividade em aberto de técnico inativo ou demitido: ninguém vai atender até trocar o técnico.
 * A OS com todas as atividades concluídas não entra: ela espera o fechamento, não um técnico.
 * O técnico da atividade é o responsável (`tecnicoId`); a equipe sempre tem um responsável.
 * A solicitação do cliente ainda não aceita também não: ela tem o aviso próprio ("Solicitações de clientes").
 * A OS do cronograma do PMOC só entra do mês dela em diante (a do mês corrente e as atrasadas): PMOC B-1.
 */
import { inicioMesBR } from "@/lib/fuso";
import { SOLICITACAO_PENDENTE } from "@/lib/solicitacoes";

/** Atividade que ainda vai acontecer ou está acontecendo */
export const ATIVIDADE_EM_ABERTO = ["AGENDADA", "EM_ANDAMENTO"] as const;

/**
 * Os status de OS que NÃO são finais (todos menos STATUS_FINAIS_OS), por extenso: `status IN (...)` usa o índice de
 * status, e o `NOT IN` obrigava o banco a ler todas as OS da empresa (a empresa com anos de uso tem dezenas de
 * milhares de concluídas). O teste confere que esta lista e os finais cobrem o enum StatusOS inteiro.
 */
export const STATUS_OS_EM_ABERTO = ["ABERTA", "AGUARDANDO_ATENDIMENTO", "AGENDADA", "EM_ANDAMENTO", "PAUSADA", "AGUARDANDO_PECA"] as const;

/** O valor do filtro na URL da lista de OS (`?tecnico=sem`) */
export const FILTRO_SEM_TECNICO = "sem";

export function whereOsSemTecnico(agora: Date = new Date()) {
  return {
    status: { in: [...STATUS_OS_EM_ABERTO] },
    OR: [
      { atividades: { some: { status: { in: [...ATIVIDADE_EM_ABERTO] }, tecnicoId: null } } },
      { atividades: { some: { status: { in: [...ATIVIDADE_EM_ABERTO] }, tecnico: { ativo: false } } } },
      { atividades: { none: { status: { not: "CANCELADA" as const } } } },
    ],
    // PMOC B-1: a OS gerada pelo cronograma do PMOC só conta a partir do MÊS em que acontece (a do mês corrente e as
    // atrasadas). Publicar um plano de 12 meses não enche o sino com o ano inteiro.
    AND: [{ OR: [{ pmocExecucoes: { none: {} } }, { atividades: { some: { status: { in: [...ATIVIDADE_EM_ABERTO] }, dataAgendada: { lt: inicioMesBR(agora, 1) } } } }] }],
    NOT: { ...SOLICITACAO_PENDENTE },
  };
}
