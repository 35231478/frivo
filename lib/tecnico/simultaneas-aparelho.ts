/**
 * OS SIMULTÂNEAS no APARELHO (leva campo 05/12, item 18) — puro: quais OS do técnico estão ocupando agora, pelo que o
 * aparelho sabe sem sinal (a lista do Meu dia guardada, o retrato guardado de cada OS se for mais novo e a fila do que
 * ele gravou e ainda não subiu). É a mesma leitura do card (lib/tecnico/chegada › situacaoDoCartao e
 * lib/pausas/regras › pausaDoCartao): um jeito só.
 */
import { pausaDoCartao } from "@/lib/pausas/regras";
import { guardadoDoRetrato, listaAindaNaoSabe, situacaoDoCartao } from "@/lib/tecnico/chegada";
import type { LocalOs, Ocupada } from "@/lib/tecnico/simultaneas";
import type { CartaoTela, OperacaoFila, RetratoAtividade } from "@/lib/tecnico/offline/tipos";

export interface RetratoGuardado { retrato: RetratoAtividade; salvoEm: number }

/** O local de uma OS: o do cartão da lista; sem ele (lista antiga), o do retrato guardado */
export function localNoAparelho(c: CartaoTela | null | undefined, g: RetratoGuardado | null | undefined): LocalOs | null {
  return c?.local ?? g?.retrato.cartao.local ?? null;
}

/**
 * As OS em andamento SEM pausa (o que ocupa o técnico). Encerrar como "não concluída" (ainda na fila) devolve a OS
 * para Agendada: não ocupa. A registrada depois de feita também não: o serviço já terminou, só faltam dados.
 */
export function ocupadasNoAparelho(
  cartoes: readonly CartaoTela[], fila: OperacaoFila[], guardados: ReadonlyMap<string, RetratoGuardado>, listaEm: number | null,
): Ocupada[] {
  const vistos = new Set<string>();
  const out: Ocupada[] = [];
  for (const c of cartoes) {
    if (vistos.has(c.atividadeId)) continue;
    vistos.add(c.atividadeId);
    const g = guardados.get(c.atividadeId) ?? null;
    const novo = g && g.salvoEm > (listaEm ?? 0);
    if ((novo ? g.retrato.cartao : c).faltaCompletar) continue;
    const { status } = situacaoDoCartao(c, fila, { guardado: g ? guardadoDoRetrato(g.retrato, g.salvoEm) : null, listaEm });
    if (status !== "EM_ANDAMENTO") continue;
    const minhas = fila.filter((o) => o.atividadeId === c.atividadeId && listaAindaNaoSabe(o, listaEm));
    if (minhas.some((o) => o.tipo === "naoConcluida")) continue;
    const pausaBase = novo ? g!.retrato.execucao.pausa ?? null : c.pausa ?? null;
    const daFila = [...fila].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
    if (pausaDoCartao(c.atividadeId, pausaBase, daFila)) continue;
    out.push({ atividadeId: c.atividadeId, osNumero: c.osNumero, local: localNoAparelho(c, g) });
  }
  return out;
}
