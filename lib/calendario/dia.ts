/**
 * AGENDA, VISÃO DIA — as contas da tela, puras: uma coluna por equipe ativa (com ou sem visita, para o despachante ver quem
 * está livre) e, no fim, "Sem equipe" quando há visita sem dono. A visita com duas equipes aparece nas duas colunas.
 */
import { DURACAO_PADRAO_MIN, PASSO_MIN, encaixar } from "@/lib/linha-do-tempo/regras";
import { grupoDoCard, type GrupoStatus } from "@/lib/calendario/cores";

export interface EquipeDaAgenda { id: string; nome: string; cor?: string | null; /** Os nomes de quem é da equipe (o balão do cabeçalho) */ membros: string[]; /** Quem está fora no dia, com o motivo ("Ana: férias") */ ausentes?: string[] }

/** A coluna das visitas sem equipe (nem no responsável) */
export const SEM_EQUIPE = "__sem_equipe__";

interface CartaoDoDia { hora: string | null; desde?: string | null; duracaoMin?: number | null; equipeIds?: string[] }
export interface ColunaDoDia<C> { id: string; nome: string; membros: string[]; ausentes: string[]; comHora: C[]; semHorario: C[] }

export const minutosDaHora = (hora: string) => { const [h, m] = hora.split(":").map(Number); return h * 60 + m; };

/** A duração da visita; sem ela, 60 min (a mesma conta do conflito de horário) */
export const duracaoDoCartao = (c: { duracaoMin?: number | null }) => (c.duracaoMin && c.duracaoMin > 0 ? c.duracaoMin : DURACAO_PADRAO_MIN);

export const encaixarNoDia = (min: number, passo = PASSO_MIN) => encaixar(min, passo);

export function colunasDoDia<C extends CartaoDoDia>(cards: C[], equipes: EquipeDaAgenda[], equipeId = ""): ColunaDoDia<C>[] {
  const ativas = new Set(equipes.map((e) => e.id));
  const coluna = (id: string, nome: string, membros: string[], dela: C[], ausentes: string[] = []): ColunaDoDia<C> => ({
    id, nome, membros, ausentes, comHora: dela.filter((c) => c.hora && !c.desde), semHorario: dela.filter((c) => !c.hora || c.desde),
  });
  const colunas = equipes.filter((e) => !equipeId || e.id === equipeId).map((e) => coluna(e.id, e.nome, e.membros, cards.filter((c) => c.equipeIds?.includes(e.id)), e.ausentes));
  // A equipe inativada depois também cai aqui: a visita não some
  const semDono = equipeId ? [] : cards.filter((c) => !c.equipeIds?.some((id) => ativas.has(id)));
  if (semDono.length || !colunas.length) colunas.push(coluna(SEM_EQUIPE, "Sem equipe", [], semDono));
  return colunas;
}

/** "5 visitas · 6h15" (o tempo é a soma das durações das que têm hora) */
export function textoDaCarga(c: Pick<ColunaDoDia<CartaoDoDia>, "comHora" | "semHorario">): string {
  const n = c.comHora.length + c.semHorario.length;
  if (!n) return "Livre";
  const min = c.comHora.reduce((s, v) => s + duracaoDoCartao(v), 0);
  const tempo = min ? ` · ${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, "0") : ""}` : "";
  return `${n} ${n === 1 ? "visita" : "visitas"}${tempo}`;
}

/** A cor do cartão no Dia é a da VISITA (a OS com duas visitas tem uma concluída e outra por fazer), não a da OS */
export function grupoDaVisita(c: { status: string; atividadeStatus?: string | null; atrasada?: boolean; deslocamento?: boolean }): GrupoStatus {
  if (c.atividadeStatus === "CONCLUIDA") return "concluida";
  return grupoDoCard({ ...c, status: c.atividadeStatus === "EM_ANDAMENTO" ? "EM_ANDAMENTO" : c.status });
}
