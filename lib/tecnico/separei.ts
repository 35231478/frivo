/**
 * App do técnico — "O QUE LEVAR": o "SEPAREI" de cada material, por dia, guardado SÓ NO APARELHO.
 * É o checklist de quem carrega o veículo: não vai ao servidor, não mexe em estoque nem na OS (nenhuma tabela nova).
 * Dias que já passaram saem sozinhos na próxima marcação.
 */
import { oQueLevarNoDia, type CartaoComMateriais, type MaterialPrevisto } from "@/lib/tecnico/o-que-levar";

/** A chave no banco do aparelho */
export const CHAVE_SEPARADO = "levarSeparado";

/** dia ("AAAA-MM-DD") → as chaves dos materiais já separados */
export type SeparadoGuardado = Record<string, string[]>;

/** Marca (ou desmarca) um material no dia; tira os dias anteriores a `hoje`. Não muda o guardado: devolve outro. */
export function marcarSeparado(g: SeparadoGuardado | null, dia: string, chave: string, sim: boolean, hoje: string): SeparadoGuardado {
  const novo: SeparadoGuardado = {};
  for (const [d, chaves] of Object.entries(g ?? {})) if (d >= hoje && chaves.length) novo[d] = chaves;
  const atual = new Set(novo[dia] ?? []);
  if (sim) atual.add(chave); else atual.delete(chave);
  if (atual.size) novo[dia] = [...atual]; else delete novo[dia];
  return novo;
}

/** Desmarca tudo do dia */
export function limparSeparados(g: SeparadoGuardado | null, dia: string): SeparadoGuardado {
  const novo = { ...(g ?? {}) };
  delete novo[dia];
  return novo;
}

/** Os separados do dia que ainda estão na lista (material que saiu da previsão não conta) */
export function separadosDoDia(g: SeparadoGuardado | null, dia: string, itens: readonly MaterialPrevisto[]): Set<string> {
  const existe = new Set(itens.map((m) => m.chave));
  return new Set((g?.[dia] ?? []).filter((k) => existe.has(k)));
}

/** "3 de 8 separados" · "Tudo separado" */
export function textoSeparados(separados: number, total: number): string {
  if (total > 0 && separados >= total) return "Tudo separado";
  return `${separados} de ${total} separado${total === 1 ? "" : "s"}`;
}

/**
 * De qual OS vem cada material do dia ("OS-12, OS-15"): para carregar na ordem das paradas. Mesmas regras da soma
 * (cada OS uma vez; encerrada não entra).
 */
export function origensDosMateriais<T extends CartaoComMateriais & { osNumero: string }>(cartoes: readonly T[], statusDe: (c: T) => string = (c) => c.status): Map<string, string[]> {
  const origens = new Map<string, string[]>();
  const vistas = new Set<string>();
  for (const c of cartoes) {
    if (vistas.has(c.osId)) continue;
    const { os } = oQueLevarNoDia([c], statusDe);
    if (!os) continue;
    vistas.add(c.osId);
    for (const m of c.materiais ?? []) {
      if (!(m.quantidade > 0)) continue;
      const lista = origens.get(m.chave) ?? [];
      if (!lista.includes(c.osNumero)) lista.push(c.osNumero);
      origens.set(m.chave, lista);
    }
  }
  return origens;
}
