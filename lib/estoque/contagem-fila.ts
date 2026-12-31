/**
 * CONTAGEM pelo celular — a FILA LOCAL e a busca, puras (sem DOM nem rede: os testes chamam direto).
 *
 * Cada item contado entra na fila do aparelho (localStorage, por contagem) antes de ir ao servidor: sem sinal, a
 * contagem continua; com sinal, a fila sobe em lote e sai do aparelho só o que o servidor confirmou (e que não foi
 * recontado no meio). Recontar o mesmo produto substitui o da fila (vale o último).
 */
import { numeroDigitado } from "@/lib/forms/erros";
import type { CodigoVisto } from "@/lib/produtos/codigo";

export interface ItemParaContar {
  produtoId: string;
  nome: string;
  /** O código à vista: o SKU ou, sem ele, o número do produto */
  codigo: CodigoVisto;
  gtin: string | null;
  unidade: string;
  /** Onde fica guardado (o Local no estoque do produto); no inventário de veículo, vazio */
  onde?: string | null;
  /** O que o servidor já tem (null = não contado) */
  quantidade: number | null;
  recontar?: boolean;
  incluido?: boolean;
}

export interface Lancamento { produtoId: string; quantidade: number; contadoEm: string }
/** A fila: produtoId → o último lançamento ainda não confirmado */
export type Fila = Record<string, Lancamento>;

export const chaveFila = (contagemId: string) => `frivo:contagem:${contagemId}:fila`;
export const chaveDados = (contagemId: string) => `frivo:contagem:${contagemId}:dados`;

/** Entra (ou substitui) na fila */
export const enfileirar = (fila: Fila, l: Lancamento): Fila => ({ ...fila, [l.produtoId]: l });

/** Tira da fila o que o servidor confirmou — só se não foi contado de novo depois do envio */
export function confirmar(fila: Fila, enviados: Lancamento[]): Fila {
  const nova = { ...fila };
  for (const e of enviados) if (nova[e.produtoId]?.contadoEm === e.contadoEm) delete nova[e.produtoId];
  return nova;
}

/** O lote a enviar (o servidor aceita até 200 por vez) */
export const loteDaFila = (fila: Fila, max = 200): Lancamento[] => Object.values(fila).sort((a, b) => a.contadoEm.localeCompare(b.contadoEm)).slice(0, max);

/** A quantidade que a tela mostra: a da fila (mais nova) ou a do servidor */
export const quantidadeVista = (i: ItemParaContar, fila: Fila): number | null => fila[i.produtoId]?.quantidade ?? i.quantidade;

const sem = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** O SKU por um pedaço; o número do produto só inteiro (“1” não traz o 10, o 11 e o 21) */
const codigoBate = (codigo: CodigoVisto, t: string) => (typeof codigo === "string" ? sem(codigo).includes(t) : codigo != null && String(codigo) === t);

/** Busca na lista por nome (sem acento, cada palavra), código ou código de barras */
export function filtrarItens(itens: ItemParaContar[], q: string): ItemParaContar[] {
  const t = sem(q);
  if (!t) return itens;
  const palavras = t.split(/\s+/);
  return itens.filter((i) => i.gtin === q.trim() || codigoBate(i.codigo, t) || palavras.every((p) => sem(i.nome).includes(p)));
}

/** O item lido pelo código de barras (ou digitado): pelo GTIN, ou pelo código do produto */
export const itemDoCodigo = (itens: ItemParaContar[], lido: string) => {
  const t = lido.trim();
  return itens.find((i) => i.gtin && i.gtin === t) ?? itens.find((i) => i.codigo != null && sem(String(i.codigo)) === sem(t)) ?? null;
};

const natural = new Intl.Collator("pt-BR", { numeric: true, sensitivity: "base" });
/** A ordem de quem anda contando: pelo lugar (A2 antes de A10), depois pelo nome (2,5 antes de 10); sem lugar, no fim */
export const ordemDeContar = (a: Pick<ItemParaContar, "nome" | "onde">, b: Pick<ItemParaContar, "nome" | "onde">) =>
  Number(!a.onde) - Number(!b.onde) || natural.compare(a.onde ?? "", b.onde ?? "") || natural.compare(a.nome, b.nome);

/** O próximo a contar depois de `atual`, na ordem da lista (dá a volta); null = todos contados */
export function proximoAContar(itens: ItemParaContar[], fila: Fila, atual: string | null): ItemParaContar | null {
  const faltam = (i: ItemParaContar) => quantidadeVista(i, fila) == null;
  const pos = atual ? itens.findIndex((i) => i.produtoId === atual) : -1;
  for (let k = 1; k <= itens.length; k++) {
    const i = itens[(pos + k + itens.length) % itens.length];
    if (i && i.produtoId !== atual && faltam(i)) return i;
  }
  return null;
}

/** "12/40": contados (servidor + fila) sobre o total */
export function progresso(itens: ItemParaContar[], fila: Fila) {
  const contados = itens.filter((i) => quantidadeVista(i, fila) != null).length;
  return { contados, total: itens.length, faltam: itens.length - contados };
}

/** Número digitado ("1.234,5", "2,5", "3") → number ≥ 0 com até 3 casas; senão null */
export function lerQuantidade(v: string): number | null {
  const n = numeroDigitado(v);
  if (n == null || n < 0 || n >= 1e9) return null;
  return Math.abs(n * 1000 - Math.round(n * 1000)) < 1e-6 ? n : null;
}
