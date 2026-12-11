/**
 * A aba Atendimento do cliente, como no Field: a linha do tempo das atividades das OS do cliente, por dia, da mais nova
 * para a mais antiga. Cada cartão diz a situação, a hora, o responsável, o tipo de atendimento e a OS (com o link).
 * Só leitura: vem das atividades gravadas.
 */
export type SituacaoAtendimento = "AGENDADA" | "EM_ANDAMENTO" | "CONCLUIDA" | "CANCELADA";

export interface AtividadeDoCliente {
  id: string;
  status: SituacaoAtendimento;
  /** O instante do cartão: a conclusão, se concluída; senão o agendado; sem os dois, quando foi criada */
  quando: string;
  semHorario: boolean;
  responsavel: { nome: string; avatar: string | null } | null;
  tipo: string | null;
  os: { id: string; numero: string };
}

export const ROTULO_SITUACAO: Record<SituacaoAtendimento, string> = {
  AGENDADA: "agendada", EM_ANDAMENTO: "em andamento", CONCLUIDA: "concluída", CANCELADA: "cancelada",
};

export function instanteDoAtendimento(a: { status: string; concluidaEm: Date | null; dataAgendada: Date | null; criadoEm: Date }): Date {
  return (a.status === "CONCLUIDA" ? a.concluidaEm ?? a.dataAgendada : a.dataAgendada) ?? a.criadoEm;
}

/** Agrupa por dia (no fuso de Brasília), na ordem que veio (já da mais nova para a mais antiga) */
export function porDia<T extends { quando: string }>(itens: readonly T[], diaDe: (iso: string) => string): { dia: string; itens: T[] }[] {
  const grupos: { dia: string; itens: T[] }[] = [];
  for (const i of itens) {
    const dia = diaDe(i.quando);
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.dia === dia) ultimo.itens.push(i);
    else grupos.push({ dia, itens: [i] });
  }
  return grupos;
}
