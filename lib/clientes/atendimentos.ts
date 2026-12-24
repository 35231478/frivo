/**
 * A aba Atendimento do cliente, como no Field: a linha do tempo das atividades das OS do cliente, por dia. Cada cartão
 * diz a situação, a hora, o responsável, o tipo de atendimento e a OS (com o link).
 * Em dois grupos (24/12): "Próximas", o que ainda vai acontecer, da mais perto para a mais longe; e "Feitas", da mais
 * nova para a mais antiga. As visitas do ano do contrato não escondem mais a última feita.
 * Só leitura: vem das atividades gravadas.
 */
export type SituacaoAtendimento = "AGENDADA" | "EM_ANDAMENTO" | "CONCLUIDA" | "CANCELADA";

export interface AtividadeDoCliente {
  id: string;
  status: SituacaoAtendimento;
  /** O instante do cartão: a conclusão, se concluída; senão o agendado; sem os dois, quando foi criada */
  quando: string;
  semHorario: boolean;
  /** Em aberto e ainda sem dia marcado */
  semData?: boolean;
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

const EM_ABERTO: ReadonlySet<SituacaoAtendimento> = new Set(["AGENDADA", "EM_ANDAMENTO"]);

/**
 * Próximas (em aberto: a em andamento, a que atrasou e as que vêm), Feitas e Canceladas. O que ainda não tem data fica
 * no fim das próximas.
 */
export function separarAtividades<T extends { status: SituacaoAtendimento; quando: string; semData?: boolean }>(lista: readonly T[]): { proximas: T[]; feitas: T[]; canceladas: T[] } {
  const nova = (a: T, b: T) => (a.quando < b.quando ? 1 : a.quando > b.quando ? -1 : 0);
  return {
    proximas: lista.filter((a) => EM_ABERTO.has(a.status)).sort((a, b) => Number(!!a.semData) - Number(!!b.semData) || -nova(a, b)),
    feitas: lista.filter((a) => a.status === "CONCLUIDA").sort(nova),
    canceladas: lista.filter((a) => a.status === "CANCELADA").sort(nova),
  };
}
