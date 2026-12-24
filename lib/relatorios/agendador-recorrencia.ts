/**
 * A recorrência do Agendador de relatórios, regra pura: repetir a cada N dias, semanas, meses ou anos.
 *
 *  - Semana: um ou vários dias da semana.
 *  - Mês: o dia 1 a 31 (mês mais curto: o último dia) ou a primeira a quarta ou a última semana, num dia da semana.
 *  - Ano: a mesma escolha do mês, num mês do ano.
 *  - Início: nada sai antes dele, e o "a cada N" conta a partir do primeiro envio.
 * O agendamento de antes (todo dia, um dia da semana, dia 1 a 28) segue igual: sem intervalo, é "a cada 1".
 */
import { diaMais, inicioSemana, rotuloMes } from "@/lib/periodo";
import { diaValido } from "@/lib/financeiro/parcelas";
import { ultimoDiaDoMes } from "@/lib/relatorios/agendador-periodos";

export const FREQUENCIAS = ["DIARIA", "SEMANAL", "MENSAL", "ANUAL"] as const;
export type Frequencia = (typeof FREQUENCIAS)[number];
/** "Repetir a cada [1] [mês]" */
export const UNIDADE: Record<Frequencia, [string, string]> = { DIARIA: ["dia", "dias"], SEMANAL: ["semana", "semanas"], MENSAL: ["mês", "meses"], ANUAL: ["ano", "anos"] };
export const MAX_INTERVALO: Record<Frequencia, number> = { DIARIA: 90, SEMANAL: 52, MENSAL: 24, ANUAL: 5 };

export const DIAS_DA_SEMANA = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"] as const;
/** De segunda a domingo, a ordem dos botões */
export const ORDEM_DOS_DIAS = [1, 2, 3, 4, 5, 6, 0] as const;
export const DIA_CURTO = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"] as const;
/** 1 a 4 e 5 = a última */
export const SEMANAS_DO_MES = [1, 2, 3, 4, 5] as const;
const ORDINAL_F = ["", "primeira", "segunda", "terceira", "quarta", "última"];
const ORDINAL_M = ["", "primeiro", "segundo", "terceiro", "quarto", "último"];
export const nomeDaSemana = (n: number) => `${ORDINAL_F[n][0].toUpperCase()}${ORDINAL_F[n].slice(1)} semana`;
export const MODOS_MES = ["DIA", "SEMANA"] as const;
export type ModoMes = (typeof MODOS_MES)[number];

export interface Quando {
  frequencia: string;
  /** SEMANAL de antes (um dia só) e o dia da semana do MENSAL e ANUAL pela semana */
  diaSemana: number | null;
  diaMes: number | null;
  intervalo?: number;
  diasSemana?: number[];
  modoMes?: string | null;
  semanaMes?: number | null;
  mesAno?: number | null;
  /** "AAAA-MM-DD" */
  inicio?: string | null;
}

const dow = (dia: string) => new Date(`${dia}T12:00:00Z`).getUTCDay();
const dom = (dia: string) => Number(dia.slice(8, 10));
const mesDe = (dia: string) => Number(dia.slice(5, 7));
const distancia = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
const mesesDesdeZero = (dia: string) => Number(dia.slice(0, 4)) * 12 + mesDe(dia);

/** Os dias da semana do SEMANAL, em ordem de segunda a domingo */
export const diasDaRepeticao = (a: Quando): number[] => {
  const dias = a.diasSemana?.length ? a.diasSemana : a.diaSemana != null ? [a.diaSemana] : [];
  return ORDEM_DOS_DIAS.filter((d) => dias.includes(d));
};

function noDiaDoMes(a: Quando, dia: string): boolean {
  const ultimo = ultimoDiaDoMes(dia.slice(0, 7)), d = dom(dia);
  if (a.modoMes === "SEMANA") {
    if (a.diaSemana !== dow(dia)) return false;
    return a.semanaMes === 5 ? d + 7 > ultimo : Math.ceil(d / 7) === a.semanaMes;
  }
  return a.diaMes != null && Math.min(a.diaMes, ultimo) === d;
}

/** O dia bate com a regra, sem olhar o "a cada N" nem o início */
function bate(a: Quando, dia: string): boolean {
  switch (a.frequencia) {
    case "DIARIA": return true;
    case "SEMANAL": return diasDaRepeticao(a).includes(dow(dia) as (typeof ORDEM_DOS_DIAS)[number]);
    case "MENSAL": return noDiaDoMes(a, dia);
    case "ANUAL": return a.mesAno === mesDe(dia) && noDiaDoMes(a, dia);
    default: return false;
  }
}

/** O primeiro envio a partir do início: é dele que o "a cada N" conta */
function primeiroEnvio(a: Quando, inicio: string): string | null {
  for (let i = 0, dia = inicio; i <= 366 * 5; i++, dia = diaMais(dia, 1)) if (bate(a, dia)) return dia;
  return null;
}

/** A regra pronta para conferir vários dias (o primeiro envio é calculado uma vez) */
export function regraDaRecorrencia(a: Quando): (dia: string) => boolean {
  const n = Math.max(1, a.intervalo ?? 1), inicio = a.inicio ?? null;
  const ancora = n > 1 && inicio ? primeiroEnvio(a, inicio) : null;
  return (dia) => {
    if (inicio && dia < inicio) return false;
    if (!bate(a, dia)) return false;
    if (!ancora) return true;
    const passou = a.frequencia === "DIARIA" ? distancia(ancora, dia)
      : a.frequencia === "SEMANAL" ? distancia(inicioSemana(ancora), inicioSemana(dia)) / 7
        : a.frequencia === "MENSAL" ? mesesDesdeZero(dia) - mesesDesdeZero(ancora)
          : Number(dia.slice(0, 4)) - Number(ancora.slice(0, 4));
    return passou % n === 0;
  };
}

/** O automático sai hoje ("AAAA-MM-DD" de Brasília)? */
export const saiNoDia = (a: Quando, dia: string): boolean => regraDaRecorrencia(a)(dia);

/** O próximo dia de envio a partir de `hoje` (hoje mesmo, se ainda não saiu); null quando a regra não cai em dia nenhum */
export function proximoEnvio(a: Quando, hoje: string, jaSaiuHoje: boolean): string | null {
  const sai = regraDaRecorrencia(a);
  let dia = jaSaiuHoje ? diaMais(hoje, 1) : hoje;
  if (a.inicio && a.inicio > dia) dia = a.inicio;
  for (let i = 0; i <= 366 * (MAX_INTERVALO.ANUAL + 4); i++, dia = diaMais(dia, 1)) if (sai(dia)) return dia;
  return null;
}

const masculino = (d: number) => d === 0 || d === 6;
const lista = (v: string[]) => (v.length < 2 ? v.join("") : `${v.slice(0, -1).join(", ")} e ${v[v.length - 1]}`);
const nomeMes = (m: number) => rotuloMes(`2000-${String(m).padStart(2, "0")}`).split(" ")[0].toLowerCase();

/** "Todo dia", "Toda segunda-feira", "A cada 2 semanas, segunda-feira e quarta-feira", "Todo mês, no dia 5", "Todo ano, no dia 5 de março" */
export function textoFrequencia(a: Quando): string {
  const n = Math.max(1, a.intervalo ?? 1);
  const cada = (f: Frequencia) => `A cada ${n} ${UNIDADE[f][1]}`;
  const noMes = a.modoMes === "SEMANA" && a.semanaMes && a.diaSemana != null
    ? masculino(a.diaSemana) ? `no ${ORDINAL_M[a.semanaMes]} ${DIAS_DA_SEMANA[a.diaSemana]}` : `na ${ORDINAL_F[a.semanaMes]} ${DIAS_DA_SEMANA[a.diaSemana]}`
    : a.diaMes != null ? `no dia ${a.diaMes}` : "";
  if (a.frequencia === "SEMANAL") {
    const dias = diasDaRepeticao(a);
    if (n === 1 && dias.length === 1) return `${masculino(dias[0]) ? "Todo" : "Toda"} ${DIAS_DA_SEMANA[dias[0]]}`;
    return `${n === 1 ? "Toda semana" : cada("SEMANAL")}, ${dias.length === 7 ? "todos os dias" : lista(dias.map((d) => DIAS_DA_SEMANA[d]))}`;
  }
  if (a.frequencia === "MENSAL") return `${n === 1 ? "Todo mês" : cada("MENSAL")}, ${noMes}`;
  if (a.frequencia === "ANUAL") return `${n === 1 ? "Todo ano" : cada("ANUAL")}, ${noMes} de ${nomeMes(a.mesAno ?? 1)}`;
  return n === 1 ? "Todo dia" : cada("DIARIA");
}

/** Confere e normaliza a recorrência que veio da tela; os erros por campo vão para `campos` */
export function lerRecorrencia(c: Record<string, unknown>, campos: Record<string, string>, hoje: string | null = null): Required<Omit<Quando, "frequencia">> & { frequencia: Frequencia } {
  const inteiro = (v: unknown, de: number, ate: number) => (v !== null && v !== "" && Number.isInteger(Number(v)) && Number(v) >= de && Number(v) <= ate ? Number(v) : null);
  const f = (FREQUENCIAS as readonly unknown[]).includes(c.frequencia) ? (c.frequencia as Frequencia) : null;
  const q = { frequencia: f ?? "MENSAL" as Frequencia, intervalo: 1, diaSemana: null as number | null, diasSemana: [] as number[], diaMes: null as number | null, modoMes: null as ModoMes | null, semanaMes: null as number | null, mesAno: null as number | null, inicio: null as string | null };
  if (!f) { campos.frequencia = "Escolha a frequência."; return q; }
  const n = c.intervalo === undefined ? 1 : inteiro(c.intervalo, 1, MAX_INTERVALO[f]);
  if (n === null) campos.intervalo = `Informe um número de 1 a ${MAX_INTERVALO[f]}.`;
  q.intervalo = n ?? 1;
  if (f === "SEMANAL") {
    const brutos = Array.isArray(c.diasSemana) && c.diasSemana.length ? c.diasSemana : c.diaSemana != null ? [c.diaSemana] : [];
    const dias = brutos.map((d) => inteiro(d, 0, 6));
    if (!dias.length || dias.includes(null)) campos.diasSemana = "Escolha ao menos um dia da semana.";
    else { q.diasSemana = ORDEM_DOS_DIAS.filter((d) => dias.includes(d)); q.diaSemana = q.diasSemana[0]; }
  }
  if (f === "MENSAL" || f === "ANUAL") {
    if (c.modoMes === "SEMANA") {
      q.modoMes = "SEMANA";
      q.semanaMes = inteiro(c.semanaMes, 1, 5);
      q.diaSemana = inteiro(c.diaSemana, 0, 6);
      if (q.semanaMes === null || q.diaSemana === null) campos.semanaMes = "Escolha a semana e o dia da semana.";
    } else {
      q.modoMes = "DIA";
      q.diaMes = inteiro(c.diaMes, 1, 31);
      if (q.diaMes === null) campos.diaMes = "Escolha um dia de 1 a 31.";
    }
    if (f === "ANUAL") {
      q.mesAno = inteiro(c.mesAno, 1, 12);
      if (q.mesAno === null) campos.mesAno = "Escolha o mês.";
    }
  }
  if (typeof c.inicio === "string" && c.inicio) {
    if (diaValido(c.inicio)) q.inicio = c.inicio;
    else campos.inicio = "Data inválida. Confira o dia, o mês e o ano.";
  } else if (q.intervalo > 1) q.inicio = hoje;
  return q;
}
