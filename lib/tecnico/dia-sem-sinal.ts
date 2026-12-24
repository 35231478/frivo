/**
 * O DIA NOVO SEM SINAL (uma semana de rua, 24/12). O técnico abre o app de manhã no subsolo ou na estrada: a lista
 * guardada é a de ontem, e a tela dizia "Nada mais agendado hoje" com serviço marcado. Duas partes:
 *
 *  - com sinal, o app deixa no aparelho a Agenda de 14 dias e as OS dos próximos dias (sexta já leva a segunda-feira);
 *  - sem sinal e com a lista de outro dia, o dia de hoje sai da Agenda guardada, com o que ficou em aberto.
 *
 * Agenda que não cobre hoje (ou nenhuma): a lista fica como estava, e a tela diz que os serviços de hoje não desceram.
 */
import type { MotorSync } from "@/lib/tecnico/offline/motor";
import { diaDeSemanaAntes, somarDias } from "@/lib/tecnico/agenda";

export const URL_AGENDA = "/api/tecnico/agenda?dias=14";
/** A Agenda guardada há menos disto não é baixada de novo a cada volta ao app */
export const AGENDA_RECENTE_MS = 60 * 60_000;
/** As OS dos próximos dias mudam pouco: no próprio dia, o Meu dia busca a cópia nova */
export const PROXIMAS_RECENTE_MS = 3 * 3_600_000;
export const PROXIMOS_DIAS = 3;
export const MAX_PROXIMAS = 20;

interface Cartao { atividadeId: string; status: string; dia?: string | null; avisos?: { CHEGOU?: unknown } | null }
interface Dia { dia?: string | null; atividades: Cartao[]; anteriores: Cartao[]; naoIniciadas?: Cartao[] }
interface AgendaGuardada { dados?: { dias?: { dia: string; atividades: Cartao[] }[]; periodo?: { de: string; ate: string } } | null; baixadoEm: number }
type Gravacao = { atividadeId: string; tipo?: string; estado: string };

/**
 * O dia de hoje montado com o que está no aparelho; null = a lista guardada já é de hoje, ou a Agenda não cobre hoje.
 * De ontem ficam a que está em andamento (ou com chegada) e a que tem gravação sem enviar; a que ninguém iniciou vai para
 * `naoIniciadas` (a linha discreta do Hoje), menos a que já tem outra data na Agenda.
 */
export function diaDaAgendaGuardada<T>(guardada: T | null, agenda: AgendaGuardada | null, fila: readonly Gravacao[], hoje: string): { dados: T; baixadoEm: number } | null {
  const g = guardada as (T & Dia) | null;
  const p = agenda?.dados?.periodo;
  if (!g?.dia || g.dia >= hoje || !Array.isArray(g.atividades) || !Array.isArray(g.anteriores)) return null;
  if (!agenda?.dados?.dias || !p || p.de > hoje || p.ate < hoje) return null;
  const atividades = agenda.dados.dias.find((d) => d.dia === hoje)?.atividades ?? [];
  const deHoje = new Set(atividades.map((c) => c.atividadeId));
  const segue = (c: Cartao) => {
    const dela = fila.filter((o) => o.atividadeId === c.atividadeId);
    if (dela.some((o) => o.estado !== "enviada")) return true;
    if (c.status === "CONCLUIDA" || c.status === "CANCELADA" || dela.some((o) => o.tipo === "concluir" || o.tipo === "naoConcluida")) return false;
    return c.status === "EM_ANDAMENTO" || !!c.avisos?.CHEGOU || dela.length > 0;
  };
  const anteriores = [...g.anteriores, ...(g.naoIniciadas ?? []), ...g.atividades].filter((c) => !deHoje.has(c.atividadeId) && segue(c));
  const comData = new Set(agenda.dados.dias.flatMap((d) => d.atividades.map((c) => c.atividadeId)));
  const desde = diaDeSemanaAntes(hoje);
  const naoIniciadas = [...(g.naoIniciadas ?? []), ...g.atividades].filter((c) => c.status === "AGENDADA" && !!c.dia && c.dia >= desde && c.dia < hoje
    && !comData.has(c.atividadeId) && !segue(c) && !fila.some((o) => o.atividadeId === c.atividadeId));
  return { dados: { ...g, dia: hoje, atividades, anteriores, naoIniciadas, saidas: undefined, outroAparelho: undefined } as T, baixadoEm: agenda.baixadoEm };
}

/** Com o dia fresco do servidor: a Agenda e as OS dos próximos dias descem para abrir sem sinal. Devolve quantas são. */
export async function prepararProximosDias(motor: Pick<MotorSync, "listaRecente" | "prepararSemSinal">, hoje: string): Promise<number> {
  const a = await motor.listaRecente<{ dias?: { dia: string; atividades: Cartao[] }[] }>("agenda", URL_AGENDA, AGENDA_RECENTE_MS);
  const ate = somarDias(hoje, PROXIMOS_DIAS);
  const ids = (a.dados?.dias ?? []).filter((d) => d.dia > hoje && d.dia <= ate).flatMap((d) => d.atividades.map((c) => c.atividadeId)).slice(0, MAX_PROXIMAS);
  if (ids.length) await motor.prepararSemSinal(ids, { recenteMs: PROXIMAS_RECENTE_MS });
  return ids.length;
}
