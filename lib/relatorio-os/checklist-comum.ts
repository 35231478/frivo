/**
 * Relatório ao cliente (revisão do REL-4453): o CHECKLIST QUE SE REPETE em todos os equipamentos sai UMA vez, no topo
 * ("Em todos os 32: Produto aplicado na evaporadora e bandeja OK · Dreno livre OK"), e o bloco de cada equipamento
 * fica só com as EXCEÇÕES (o item com outro resultado, com observação, com medição, ou que nem todos têm). Puro: a
 * página do link e o PDF usam o mesmo.
 *
 * Um item é comum quando TODOS os equipamentos (dois ou mais) têm o mesmo item com o mesmo resultado, sem observação
 * e sem medição: no checklist do tipo de equipamento, a mesma situação (OK, Atenção, Não se aplica); no formulário do
 * tipo, a mesma resposta. O texto do item é comparado sem acento, sem caixa e sem pontuação.
 */
import { ROTULO_STATUS } from "@/lib/execucao/pendencias";
import type { BlocoEquipamento } from "@/lib/relatorio-os/dados";

export interface ItemComum { texto: string; resultado: string }
/** O que se repete: em quantos (todos) e os itens, na ordem em que aparecem */
export interface ChecklistComum { total: number; itens: ItemComum[] }

type Bloco = Pick<BlocoEquipamento, "checklistTipo" | "checklist">;

const chave = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

type ItemTipo = BlocoEquipamento["checklistTipo"][number]["itens"][number];
type ItemForm = BlocoEquipamento["checklist"][number]["itens"][number];

/** A assinatura do item: o texto e o resultado; null = nunca é comum (sem situação, com observação ou com medição) */
const assinaturaTipo = (it: ItemTipo) => (it.status && !it.observacao && !it.medicao && !it.audio ? `t|${chave(it.texto)}|${it.status}` : null);
const assinaturaForm = (it: ItemForm) => ((it.valor ?? "").trim() ? `f|${chave(it.label)}|${chave(it.valor)}` : null);

function assinaturasDo(b: Bloco): Set<string> {
  const s = new Set<string>();
  for (const g of b.checklistTipo) for (const it of g.itens) { const a = assinaturaTipo(it); if (a) s.add(a); }
  for (const g of b.checklist) for (const it of g.itens) { const a = assinaturaForm(it); if (a) s.add(a); }
  return s;
}

/**
 * Separa o checklist comum dos blocos. Menos de dois equipamentos ou nada em comum: `comum` null e os blocos como
 * vieram. Os blocos devolvidos ficam só com as exceções (o grupo que esvazia sai).
 */
export function separarChecklistComum<B extends Bloco>(blocos: B[]): { comum: ChecklistComum | null; blocos: B[] } {
  if (blocos.length < 2) return { comum: null, blocos };
  const [primeiro, ...resto] = blocos.map(assinaturasDo);
  const comuns = new Set([...primeiro].filter((a) => resto.every((r) => r.has(a))));
  if (!comuns.size) return { comum: null, blocos };

  // Os itens comuns na ordem do primeiro equipamento, com o texto como ele foi escrito
  const itens: ItemComum[] = [];
  const vistos = new Set<string>();
  const b0 = blocos[0];
  for (const g of b0.checklistTipo) for (const it of g.itens) {
    const a = assinaturaTipo(it);
    if (a && comuns.has(a) && !vistos.has(a)) { vistos.add(a); itens.push({ texto: it.texto, resultado: ROTULO_STATUS[it.status!] }); }
  }
  for (const g of b0.checklist) for (const it of g.itens) {
    const a = assinaturaForm(it);
    if (a && comuns.has(a) && !vistos.has(a)) { vistos.add(a); itens.push({ texto: it.label, resultado: it.valor }); }
  }

  const semComuns = blocos.map((b) => ({
    ...b,
    checklistTipo: b.checklistTipo.map((g) => ({ ...g, itens: g.itens.filter((it) => !comuns.has(assinaturaTipo(it) ?? "")) })).filter((g) => g.itens.length),
    checklist: b.checklist.map((g) => ({ ...g, itens: g.itens.filter((it) => !comuns.has(assinaturaForm(it) ?? "")) })).filter((g) => g.itens.length),
  }));
  return { comum: { total: blocos.length, itens }, blocos: semComuns };
}

/** "Em todos os 32" (o rótulo da linha no topo) */
export const rotuloComum = (c: ChecklistComum) => `Em todos os ${c.total}`;
/** "Produto aplicado na evaporadora e bandeja OK · Dreno livre OK" */
export const textoItensComuns = (c: ChecklistComum) => c.itens.map((i) => `${i.texto} ${i.resultado}`).join(" · ");
