/** OS DO QUE JÁ FOI FEITO: quantos itens do checklist ainda estão sem resposta no cartão, antes de registrar. Puro. */
import type { EquipamentoContado } from "@/lib/ia/contar";
import type { Conferida } from "@/lib/os/ja-feita/guardadas";

/**
 * Antes de conferir, o que a fala respondeu já conta como respondido; depois, só o que foi confirmado. A observação sem
 * resposta não conta: a OS a cobra na conclusão.
 */
export function itensQueFaltam(e: Pick<EquipamentoContado, "itens" | "perguntas" | "faltam">, conferida?: Pick<Conferida, "operacoes">): number {
  const propostos = e.itens.filter((i) => i.status || i.valor !== undefined).map((i) => i.itemId);
  const todos = new Set([...e.itens.map((i) => i.itemId), ...e.perguntas.flatMap((p) => p.itemId ?? []), ...e.faltam.map((f) => f.itemId)]);
  const respondidos = conferida
    ? conferida.operacoes.flatMap((o) => (o.tipo === "resposta" && ("status" in o.dados || "valor" in o.dados) ? [o.itemId] : []))
    : propostos;
  for (const id of respondidos) todos.delete(id);
  return todos.size;
}

/** "Falta 1 item", "Faltam 3 itens" ou vazio */
export const textoItensQueFaltam = (n: number) => (n ? (n === 1 ? "Falta 1 item" : `Faltam ${n} itens`) : "");
