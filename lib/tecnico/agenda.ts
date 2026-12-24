/**
 * P-13 (varredura g1-15): o período da Agenda do app. A lista abre com hoje e os próximos 14 dias; no fim, "Ver mais
 * 14 dias" estende para a frente e "Dias anteriores" traz os 7 dias de antes. Cada trecho é um pedido próprio à rota
 * (/api/tecnico/agenda?desde=N&dias=M) e fica guardado no aparelho com a sua chave (abre sem sinal o que já desceu).
 *
 * Os limites valem no servidor (`periodoDaAgenda`): um pedido nunca passa de 31 dias, nem começa antes dos 7 dias
 * anteriores, nem termina depois do horizonte (12 semanas). Sem os parâmetros, a resposta é a de sempre (14 dias).
 */

/** O que a Agenda mostra ao abrir: hoje e os próximos 13 dias */
export const AGENDA_DIAS_PADRAO = 14;
/** "Ver mais 14 dias": o tamanho de cada trecho para a frente */
export const AGENDA_PASSO = 14;
/** "Dias anteriores": quantos dias antes de hoje */
export const AGENDA_DIAS_ANTES = 7;
/** Até onde a Agenda vai para a frente (12 semanas a partir de hoje): o último "Ver mais" chega aqui */
export const AGENDA_HORIZONTE = 84;
/** O maior período de um pedido */
export const AGENDA_MAX_DIAS = 31;

/** O período pedido: `desde` é o primeiro dia (0 = hoje, -7 = sete dias antes), `dias` quantos dias a partir dele */
export interface PeriodoAgenda { desde: number; dias: number }

const inteiro = (v: string | null): number | null => {
  if (v === null || v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : null;
};
const entre = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/**
 * Lê `desde` e `dias` da URL, sempre dentro dos limites: `desde` de -7 até o último dia do horizonte; `dias` de 1 a 31
 * e sem passar do horizonte. Valor ausente, zero ou inválido = o padrão (hoje, 14 dias).
 */
export function periodoDaAgenda(params: URLSearchParams): PeriodoAgenda {
  const desde = entre(inteiro(params.get("desde")) ?? 0, -AGENDA_DIAS_ANTES, AGENDA_HORIZONTE - 1);
  const dias = entre(inteiro(params.get("dias")) || AGENDA_DIAS_PADRAO, 1,Math.min(AGENDA_MAX_DIAS, AGENDA_HORIZONTE - desde));
  return { desde, dias };
}

/* ── no aparelho ── */

/** Um trecho a mais da Agenda: "frente" (Ver mais 14 dias) ou "antes" (Dias anteriores) */
export type TrechoAgenda = { tipo: "frente"; desde: number } | { tipo: "antes" };

/** Os trechos "Ver mais" possíveis: 14, 28, … até o horizonte */
export const DESDES_FRENTE: number[] = Array.from(
  { length: Math.floor((AGENDA_HORIZONTE - AGENDA_DIAS_PADRAO) / AGENDA_PASSO) },
  (_, i) => AGENDA_DIAS_PADRAO + i * AGENDA_PASSO,
);

/** O próximo "Ver mais 14 dias" depois de `carregados` trechos (null = chegou ao horizonte: o botão some) */
export const proximoDesde = (carregados: number): number | null => DESDES_FRENTE[carregados] ?? null;

/** A chave no banco do aparelho (a lista de 14 dias continua em "agenda") */
export const chaveDoTrecho = (t: TrechoAgenda): `agenda:${string}` => (t.tipo === "antes" ? `agenda:-${AGENDA_DIAS_ANTES}` : `agenda:+${t.desde}`);

/** A URL do trecho */
export const urlDoTrecho = (t: TrechoAgenda) =>
  t.tipo === "antes" ? `/api/tecnico/agenda?desde=-${AGENDA_DIAS_ANTES}&dias=${AGENDA_DIAS_ANTES}` : `/api/tecnico/agenda?desde=${t.desde}&dias=${AGENDA_PASSO}`;

/** Quantos dias a lista cobre para a frente ("14 dias", "28 dias") */
export const diasDaAgenda = (trechosFrente: number) => AGENDA_DIAS_PADRAO + trechosFrente * AGENDA_PASSO;

/**
 * Junta os dias da lista de 14 com os dos trechos "Ver mais" (em ordem, sem repetir o dia: vale o primeiro que trouxe
 * o dia, a lista de 14 antes dos trechos). Um trecho guardado num dia anterior pode cobrir um dia que já está na lista.
 */
export function juntarDiasAgenda<G extends { dia: string }>(base: G[], trechos: G[][]): G[] {
  const vistos = new Set<string>();
  const todos: G[] = [];
  for (const g of [...base, ...trechos.flat()]) {
    if (vistos.has(g.dia)) continue;
    vistos.add(g.dia);
    todos.push(g);
  }
  return todos.sort((a, b) => a.dia.localeCompare(b.dia));
}

/**
 * Os "Dias anteriores": só os dias antes de hoje, do mais recente para o mais antigo (a lista desce para trás a partir
 * de ontem). Um trecho guardado ontem pode trazer o dia que hoje já está na lista: fica fora.
 */
export function diasAnteriores<G extends { dia: string }>(grupos: G[], hoje: string): G[] {
  return grupos.filter((g) => g.dia < hoje).sort((a, b) => b.dia.localeCompare(a.dia));
}

/* ── direção A: a faixa da semana e os dias sem OS ── */

const SIGLAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"] as const;
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"] as const;
const meioDia = (dia: string) => new Date(`${dia}T12:00:00Z`);

/** O dia `n` dias depois (ou antes, com n negativo) da chave "AAAA-MM-DD" */
export function somarDias(dia: string, n: number): string {
  const d = meioDia(dia);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** O último dia de semana (segunda a sexta) antes de `dia`: na segunda-feira, a sexta */
export function diaDeSemanaAntes(dia: string): string {
  let d = somarDias(dia, -1);
  while ([0, 6].includes(meioDia(d).getUTCDay())) d = somarDias(d, -1);
  return d;
}

/** Os dias de `de` até `ate` (inclusive), em ordem; vazio quando `ate` vem antes de `de` */
export function diasEntre(de: string, ate: string): string[] {
  const dias: string[] = [];
  for (let d = de; d <= ate && dias.length < 400; d = somarDias(d, 1)) dias.push(d);
  return dias;
}

/** A segunda-feira da semana do dia (a faixa vai de segunda a domingo) */
export const inicioDaSemana = (dia: string): string => somarDias(dia, -((meioDia(dia).getUTCDay() + 6) % 7));

export interface DiaDaFaixa {
  dia: string;
  sigla: (typeof SIGLAS)[number];
  numero: number;
  /** Quantas OS o dia tem (0 = sem serviço: o dia fica discreto) */
  os: number;
  hoje: boolean;
  /** O dia está na parte da Agenda já carregada (tocar leva até ele na lista) */
  carregado: boolean;
}

/** Os 7 dias da semana que começa em `inicio`, com a contagem de OS de cada um */
export function faixaDaSemana(inicio: string, contagem: ReadonlyMap<string, number>, hoje: string, carregado: { de: string; ate: string }): DiaDaFaixa[] {
  return diasEntre(inicio, somarDias(inicio, 6)).map((dia) => ({
    dia, sigla: SIGLAS[meioDia(dia).getUTCDay()], numero: Number(dia.slice(8, 10)), os: contagem.get(dia) ?? 0,
    hoje: dia === hoje, carregado: dia >= carregado.de && dia <= carregado.ate,
  }));
}

/** "21 a 27 dez"; virando o mês, "29 dez a 4 jan" */
export function rotuloDoPeriodo(de: string, ate: string): string {
  const parte = (d: string) => ({ n: Number(d.slice(8, 10)), m: MESES[Number(d.slice(5, 7)) - 1] });
  const a = parte(de), b = parte(ate);
  return a.m === b.m ? `${a.n} a ${b.n} ${b.m}` : `${a.n} ${a.m} a ${b.n} ${b.m}`;
}

/** A semana que começa em `inicio`: "21 a 27 dez" */
export const rotuloDaSemana = (inicio: string): string => rotuloDoPeriodo(inicio, somarDias(inicio, 6));

export type BlocoAgenda<G> = { tipo: "dia"; g: G } | { tipo: "vazio"; de: string; ate: string; dias: string[] };

/**
 * A lista da Agenda com os dias sem OS no meio, discretos: de `de` até `ate`, cada dia com OS é um bloco e os dias
 * seguidos sem OS viram UMA linha só ("24 a 27 dez, Sem OS"). Hoje fica sempre numa linha própria, mesmo sem OS. Um
 * grupo fora do período continua na lista, no lugar dele.
 */
export function blocosDaAgenda<G extends { dia: string; atividades: unknown[] }>(grupos: G[], de: string, ate: string, hoje: string): BlocoAgenda<G>[] {
  const porDia = new Map(grupos.filter((g) => g.atividades.length).map((g) => [g.dia, g]));
  const dias = [...new Set([...diasEntre(de, ate), ...porDia.keys()])].sort();
  const blocos: BlocoAgenda<G>[] = [];
  for (const dia of dias) {
    const g = porDia.get(dia);
    if (g) { blocos.push({ tipo: "dia", g }); continue; }
    const ultimo = blocos[blocos.length - 1];
    // Junta com o vazio de ontem (o dia anterior, sem buraco), menos quando um dos dois é hoje
    if (ultimo?.tipo === "vazio" && somarDias(ultimo.ate, 1) === dia && dia !== hoje && ultimo.ate !== hoje) {
      ultimo.ate = dia; ultimo.dias.push(dia);
    } else blocos.push({ tipo: "vazio", de: dia, ate: dia, dias: [dia] });
  }
  return blocos;
}
