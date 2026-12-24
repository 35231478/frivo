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
import { textoDuracao } from "@/lib/viagens/duracao";

/** Uma atividade do dia, só com o que o painel mostra */
export interface AtividadePainel {
  id: string;
  osId: string;
  numero: string;
  cliente: string;
  titulo: string;
  /** O tipo de serviço ("Manutenção preventiva"); sem tipo, a lista mostra o título */
  tipo?: string | null;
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
export const hrefPainelDia = (dia: string, hoje: string, base = "/dashboard") => (dia === hoje ? base : `${base}?dia=${dia}`);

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

/**
 * Quantas de cada situação, na ordem da legenda, mesmo com zero. Como no Field, a pendente (sem executor) não tem linha
 * própria: conta como agendada.
 */
export function contagemPorSituacao(atividades: readonly Pick<AtividadePainel, "situacao">[]): { situacao: Situacao; quantidade: number }[] {
  return SITUACOES.filter((s) => s !== "PENDENTE").map((s) => ({ situacao: s, quantidade: atividades.filter((a) => situacaoNoPainel(a.situacao) === s).length }));
}

/** A linha embaixo do título do Início: "Quarta-feira, 23 de dezembro de 2026 · 4 atividades para hoje" (`null` = sem o número) */
export function linhaDoInicio(hoje: string, atividades: number | null): string {
  const [a, m, d] = hoje.split("-").map(Number);
  const semana = SEMANA[new Date(Date.UTC(a, m - 1, d)).getUTCDay()];
  const data = `${semana[0].toUpperCase()}${semana.slice(1)}, ${d} de ${MESES[m - 1].toLowerCase()} de ${a}`;
  if (atividades === null) return data;
  return `${data} · ${atividades === 0 ? "nenhuma atividade para hoje" : `${atividades} ${atividades === 1 ? "atividade" : "atividades"} para hoje`}`;
}

/** A situação como o Início mostra: a pendente aparece como agendada */
export const situacaoNoPainel = (s: Situacao): Situacao => (s === "PENDENTE" ? "AGENDADA" : s);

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

/**
 * A visita com a hora marcada já passada e que ninguém começou: "Não iniciada há 40 min". É a mesma regra do número "Não
 * iniciadas no horário" (lib/despacho/regras › condPassouDoHorario); quem já está a caminho mostra a situação dele.
 */
export function naoIniciadaHa(a: Pick<AtividadePainel, "inicio" | "semHorario" | "desde" | "situacao">, agora: string | Date): string | null {
  if (a.desde || !a.inicio || a.semHorario || situacaoNoPainel(a.situacao) !== "AGENDADA") return null;
  const min = Math.floor((new Date(agora).getTime() - new Date(a.inicio).getTime()) / 60_000);
  return min >= 1 ? `Não iniciada há ${textoDuracao(min)}` : null;
}

/** A faixa em que o dia está: a última hora que já começou (null = o dia ainda não começou ou não tem hora marcada) */
export function faixaDeAgora(faixas: readonly FaixaHora[], agora: string | Date): string | null {
  const hora = Number(horaBR(agora).slice(0, 2));
  return faixas.filter((f) => /^\d+ h$/.test(f.rotulo) && parseInt(f.rotulo, 10) <= hora).at(-1)?.rotulo ?? null;
}

/** Com visita na mão e o app sem falar com o servidor há pelo menos isto: a pessoa pode estar sem sinal ou sem bateria */
export const SEM_CONTATO_MIN = 60;
/** "Sem sinal há 1 h 20 min": quem tem visita em andamento, ou com a hora já passada, e o app calado. Nunca entrou no app: nada */
export function semSinalHa(contatoEm: string | Date | null | undefined, agora: string | Date): string | null {
  if (!contatoEm) return null;
  const min = Math.floor((new Date(agora).getTime() - new Date(contatoEm).getTime()) / 60_000);
  if (min < SEM_CONTATO_MIN) return null;
  return min >= 24 * 60 ? "Sem sinal há mais de um dia" : `Sem sinal há ${textoDuracao(min)}`;
}

/** Os técnicos de um grupo em paralelo, sem repetir, na ordem em que aparecem */
export const tecnicosDoGrupo = (g: GrupoHorario) => [...new Set(g.atividades.flatMap((a) => a.tecnicoIds))];
