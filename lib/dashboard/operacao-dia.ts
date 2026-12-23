/**
 * "OPERAÇÃO DO DIA" do Painel operacional (correção do Edione, 18/12: o Início do Field) — regra pura, sem banco e sem
 * React. À esquerda, o dia com as setas, "X de Y atividades concluídas", a barra e a contagem por situação; à
 * direita, a lista por horário, com as atividades do mesmo horário juntas ("3 atividades em paralelo").
 *
 * As situações e as cores são as da Linha do tempo e do Mapa (lib/operacao/situacao): a mesma atividade tem a mesma
 * situação nas três telas.
 */
import { SITUACOES, type Situacao } from "@/lib/operacao/situacao";
import { diaMais } from "@/lib/periodo";
import { horaBR } from "@/lib/fuso";

/** Uma atividade do dia, só com o que o painel mostra */
export interface AtividadePainel {
  id: string;
  osId: string;
  numero: string;
  cliente: string;
  titulo: string;
  /** Início agendado (ISO) */
  inicio: string | null;
  semHorario: boolean;
  duracaoMin: number | null;
  situacao: Situacao;
  tecnicoIds: string[];
  /** Em curso desde outro dia ("31/12"): a hora agendada não é de hoje */
  desde?: string | null;
}

/** O endereço do painel num dia (hoje = sem o parâmetro) */
export const hrefPainelDia = (dia: string, hoje: string) => (dia === hoje ? "/dashboard" : `/dashboard?dia=${dia}`);

/** A Agenda na semana do dia ("Ver no calendário") */
export function hrefCalendarioDia(dia: string): string {
  const [a, m, d] = dia.split("-").map(Number);
  return `/calendario?view=semanal&ano=${a}&mes=${m}&dia=${d}`;
}

export const diaAnterior = (dia: string) => diaMais(dia, -1);
export const diaSeguinte = (dia: string) => diaMais(dia, 1);

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const SEMANA = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

/** O cabeçalho do dia, como o Field: "18", "Dezembro" e "Hoje, sexta-feira" (ou "Ontem", "Amanhã", só o dia da semana) */
export function rotuloDoDia(dia: string, hoje: string): { numero: string; mes: string; semana: string } {
  const [a, m, d] = dia.split("-").map(Number);
  const semana = SEMANA[new Date(Date.UTC(a, m - 1, d)).getUTCDay()];
  const perto = dia === hoje ? "Hoje" : dia === diaMais(hoje, -1) ? "Ontem" : dia === diaMais(hoje, 1) ? "Amanhã" : null;
  return { numero: String(d), mes: a === Number(hoje.slice(0, 4)) ? MESES[m - 1] : `${MESES[m - 1]} de ${a}`, semana: perto ? `${perto}, ${semana}` : semana[0].toUpperCase() + semana.slice(1) };
}

/** Quantas de cada situação (todas as sete, na ordem da legenda, mesmo com zero) */
export function contagemPorSituacao(atividades: readonly Pick<AtividadePainel, "situacao">[]): { situacao: Situacao; quantidade: number }[] {
  return SITUACOES.map((s) => ({ situacao: s, quantidade: atividades.filter((a) => a.situacao === s).length }));
}

/** "X de Y atividades concluídas": a cancelada não conta no total (não é mais para fazer) */
export function concluidasDoDia(atividades: readonly Pick<AtividadePainel, "situacao">[]): { concluidas: number; total: number } {
  const validas = atividades.filter((a) => a.situacao !== "CANCELADA");
  return { concluidas: validas.filter((a) => a.situacao === "CONCLUIDA").length, total: validas.length };
}

export const textoConcluidas = ({ concluidas, total }: { concluidas: number; total: number }) =>
  `${concluidas} de ${total} ${total === 1 ? "atividade concluída" : "atividades concluídas"}`;

/** Um horário da lista: as atividades que começam juntas (mais de uma = "em paralelo") */
export interface GrupoHorario { hora: string | null; atividades: AtividadePainel[] }
/** Uma faixa da lista: a hora cheia ("8 h") ou "Sem horário", com os horários dela */
export interface FaixaHora { rotulo: string; grupos: GrupoHorario[] }

/**
 * A lista por horário: faixas pela hora cheia (no relógio de Brasília) e, dentro delas, as atividades que começam no
 * mesmo minuto juntas. As sem horário vão para o fim, numa faixa só. As em curso desde outro dia abrem a lista.
 */
export function faixasDoDia(atividades: readonly AtividadePainel[]): FaixaHora[] {
  const antes = atividades.filter((a) => a.desde);
  const comHora = atividades.filter((a) => !a.desde && a.inicio && !a.semHorario)
    .map((a) => ({ a, hora: horaBR(a.inicio!) }))
    .sort((x, y) => x.hora.localeCompare(y.hora));
  const faixas: FaixaHora[] = antes.length ? [{ rotulo: "Começadas antes", grupos: antes.map((a) => ({ hora: null, atividades: [a] })) }] : [];
  for (const { a, hora } of comHora) {
    const rotulo = `${Number(hora.slice(0, 2))} h`;
    let faixa = faixas.at(-1);
    if (!faixa || faixa.rotulo !== rotulo) { faixa = { rotulo, grupos: [] }; faixas.push(faixa); }
    const grupo = faixa.grupos.at(-1);
    if (grupo && grupo.hora === hora) grupo.atividades.push(a);
    else faixa.grupos.push({ hora, atividades: [a] });
  }
  const semHora = atividades.filter((a) => !a.desde && (!a.inicio || a.semHorario));
  if (semHora.length) faixas.push({ rotulo: "Sem horário", grupos: [{ hora: null, atividades: [...semHora] }] });
  return faixas;
}

/** O fim previsto ("~09:30"): o início mais a duração; sem duração, nada */
export function fimPrevisto(a: Pick<AtividadePainel, "inicio" | "semHorario" | "duracaoMin" | "desde">): string | null {
  if (a.desde || !a.inicio || a.semHorario || !a.duracaoMin) return null;
  return horaBR(new Date(new Date(a.inicio).getTime() + a.duracaoMin * 60_000));
}

/** Os técnicos de um grupo em paralelo, sem repetir, na ordem em que aparecem */
export const tecnicosDoGrupo = (g: GrupoHorario) => [...new Set(g.atividades.flatMap((a) => a.tecnicoIds))];
