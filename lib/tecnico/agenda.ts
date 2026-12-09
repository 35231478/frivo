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
