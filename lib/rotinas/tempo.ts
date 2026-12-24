/**
 * O tempo da rodada (docs/rotinas/README.md). A Vercel corta a função no limite (maxDuration) sem avisar: com muitas
 * empresas, as do fim da lista ficavam sem vez, e eram sempre as mesmas. Agora:
 *  - a rodada para de começar trabalho antes do limite (temTempo) e anota quanto faltou (ficouParaDepois);
 *  - quem falta é atendido numa parte seguinte, chamada pela própria rota (lib/rotinas/servidor › responderRotina);
 *  - a fila começa por quem está há mais tempo sem vez (filaDoDia): se nem as partes derem conta, amanhã começa por eles.
 * Fora de uma rodada agendada (o botão da tela, uma empresa só), nada disso vale: roda até o fim.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { prisma } from "@/lib/prisma";
import type { IdRotina } from "@/lib/rotinas/catalogo";

/** Quanto a parte trabalha antes de parar de começar coisa nova (as rotas têm 300 s; a de avisos no celular, 120 s) */
export const TEMPO_DA_PARTE_MS = 230_000;
const TEMPO_CURTO: Partial<Record<IdRotina, number>> = { push: 90_000, municipios: 90_000 };
/** Quantas partes a rotina roda no mesmo dia, no máximo (para não rodar em laço) */
export const MAX_PARTES_DA_ROTINA = 20;

export interface Relogio { rotina: IdRotina; prazo: number; /** Quando começou a parte 1: quem já teve vez depois disso não entra de novo */ desde: Date | null; parte: number; faltam: number }

const relogio = new AsyncLocalStorage<Relogio>();

export const relogioDaRodada = (rotina: IdRotina, parte = 1, desde: Date | null = null): Relogio =>
  ({ rotina, prazo: Date.now() + (TEMPO_CURTO[rotina] ?? TEMPO_DA_PARTE_MS), desde, parte, faltam: 0 });
export const comRelogio = <T>(r: Relogio, fn: () => Promise<T>): Promise<T> => relogio.run(r, fn);

/** Ainda dá para começar mais um? (fora de uma rodada agendada, sempre) */
export function temTempo(): boolean {
  const r = relogio.getStore();
  return !r || Date.now() < r.prazo;
}
/** Anota o que não coube nesta parte */
export function ficouParaDepois(quantos = 1) {
  const r = relogio.getStore();
  if (r) r.faltam += quantos;
}

/** Percorre `itens` enquanto houver tempo; o resto fica anotado para a parte seguinte */
export function* enquantoDerTempo<T>(itens: readonly T[]): Generator<T> {
  for (let i = 0; i < itens.length; i++) {
    if (!temTempo()) { ficouParaDepois(itens.length - i); return; }
    yield itens[i];
  }
}

/**
 * As empresas da rodada: primeiro quem está há mais tempo sem vez (rotina_estados guarda o último acerto e a última falha).
 * Na parte 2 em diante, só quem ainda não teve vez hoje. Uma fila por rotina.
 */
export async function filaDoDia(empresaIds: Iterable<string>): Promise<Generator<string>> {
  const ids = [...empresaIds];
  const r = relogio.getStore();
  if (!r || !ids.length) return enquantoDerTempo(ids);
  const estados = await prisma.rotinaEstado.findMany({
    where: { rotina: r.rotina, empresaId: { in: ids } }, select: { empresaId: true, ultimoOkEm: true, ultimaFalhaEm: true },
  }).catch(() => []);
  const vez = new Map(estados.map((e) => [e.empresaId, Math.max(e.ultimoOkEm?.getTime() ?? 0, e.ultimaFalhaEm?.getTime() ?? 0)]));
  const de = (id: string) => vez.get(id) ?? 0;
  const fila = r.desde ? ids.filter((id) => de(id) < r.desde!.getTime()) : ids;
  return enquantoDerTempo(fila.sort((a, b) => de(a) - de(b)));
}

/** ?parte=2&desde=…: a continuação que a própria rota chamou (a rota já conferiu o segredo) */
export function lerParte(url: string | undefined): { parte: number; desde: Date | null } {
  if (!url) return { parte: 1, desde: null };
  const q = new URL(url).searchParams;
  const parte = Math.floor(Number(q.get("parte"))), desde = new Date(q.get("desde") ?? "");
  return parte > 1 && parte <= MAX_PARTES_DA_ROTINA && !Number.isNaN(desde.getTime()) ? { parte, desde } : { parte: 1, desde: null };
}

/** Chama a parte seguinte. Só espera a chamada sair: ela roda na sua própria função, com o seu tempo */
export async function chamarContinuacao(caminho: string, parte: number, desde: Date): Promise<void> {
  const { baseUrl } = await import("@/lib/email");
  const url = baseUrl();
  if (!url || !process.env.CRON_SECRET) return;
  await fetch(`${url}${caminho}?parte=${parte}&desde=${encodeURIComponent(desde.toISOString())}`, {
    headers: { authorization: `Bearer ${process.env.CRON_SECRET}` }, signal: AbortSignal.timeout(10_000),
  }).catch(() => null); // o tempo de espera acabou: a parte seguinte segue rodando
}
