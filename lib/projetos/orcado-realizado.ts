/**
 * PROJETOS / OBRAS (O-3, PR C) — ORÇADO × REALIZADO × COMPROMETIDO da obra, por grupo e por capítulo da planilha de custo,
 * e as margens. Regras PURAS (sem banco).
 *
 *  - ORÇADO: a planilha de custo (o subtotal de cada capítulo, no grupo dele).
 *  - REALIZADO: o custo real (lib/projetos/custo-real), distribuído nos capítulos:
 *     - o material com produto vai para o(s) capítulo(s) que preveem aquele produto, na proporção do previsto;
 *     - o material sem produto na planilha (o "Não previsto") fica na linha "Não previsto";
 *     - o resto (notas sem produto, compras em campo, mão de obra, despesas, contas) vai para os capítulos do grupo dele,
 *       na proporção do orçado; sem capítulo do grupo, fica em "Fora da planilha".
 *  - COMPROMETIDO: o que falta chegar dos pedidos de compra abertos da obra (pelo valor estimado do item; sem ele, pelo
 *    último custo de compra), distribuído como o material.
 *  - PROJETADO de cada capítulo: o maior entre o orçado e o realizado + comprometido (o capítulo que estourou leva o
 *    estouro para o fim; o que está abaixo ainda deve gastar o orçado).
 *  - MARGEM REAL ATÉ AGORA: (a receita até agora − o realizado) ÷ a receita até agora. A receita até agora é o medido
 *    (obra por medição) ou a receita × o avanço físico.
 *  - MARGEM PROJETADA: (a receita − o projetado) ÷ a receita.
 * Tudo em centavos exatos: a parte que sobra do arredondamento vai para a última fatia.
 */
import { round2 as r2 } from "@/lib/arredondar";
import { GRUPOS_CUSTO, LABEL_GRUPO, type GrupoCusto } from "@/lib/projetos/planilha";
import { grupoDe } from "@/lib/projetos/custo";
import type { CustoReal } from "@/lib/projetos/custo-real";


export interface CapituloCusto { id: string; codigo: string | null; nome: string; grupo: string | null; itens: readonly { produtoId: string | null; quantidade: number; valorUnitario: number; pessoas?: number | null }[] }
/** O comprometido de um produto (pedidos abertos da obra) */
/** `servico`: o pedido aberto é de serviço (Terceiros) */
export interface Comprometido { produtoId: string | null; valor: number; servico?: boolean }

export type ChaveLinha = string; // id do capítulo, "nao-previsto" ou "fora:<GRUPO>"
export interface LinhaOrcadoRealizado {
  chave: ChaveLinha;
  codigo: string | null;
  nome: string;
  grupo: GrupoCusto;
  orcado: number;
  realizado: number;
  comprometido: number;
  projetado: number;
  /** o realizado passou do orçado (capítulo com orçado) */
  acima: boolean;
  /** realizado ÷ orçado, em %, 1 casa (null sem orçado) */
  consumido: number | null;
}
/** O material usado em campo que não saiu do estoque: quantos produtos e em quais OS */
export interface MaterialSemBaixa { produtos: number; os: { osId: string; numero: string }[] }
export interface OrcadoRealizado {
  capitulos: LinhaOrcadoRealizado[];
  grupos: { grupo: GrupoCusto; rotulo: string; orcado: number; realizado: number; comprometido: number; projetado: number; acima: boolean }[];
  total: { orcado: number; realizado: number; comprometido: number; projetado: number };
  receita: number | null;
  receitaAteAgora: number | null;
  /** % com 1 casa; null sem receita */
  margemPrevista: number | null;
  margemReal: number | null;
  margemProjetada: number | null;
  /** os capítulos com o realizado acima do orçado */
  acima: { chave: string; nome: string; orcado: number; realizado: number; excesso: number }[];
}

const pct = (num: number, den: number | null) => (den === null || den === 0 ? null : Math.round((num / den) * 1000) / 10);
const totalItem = (i: { quantidade: number; valorUnitario: number }) => r2(i.quantidade * i.valorUnitario);

/** Divide o valor em partes proporcionais aos pesos, em centavos exatos (a sobra vai para a última); pesos zerados = partes iguais */
export function ratear(valor: number, pesos: readonly number[]): number[] {
  if (!pesos.length) return [];
  const soma = pesos.reduce((s, p) => s + Math.max(0, p), 0);
  const ps = soma > 0 ? pesos.map((p) => Math.max(0, p) / soma) : pesos.map(() => 1 / pesos.length);
  const partes = ps.map((p) => r2(valor * p));
  partes[partes.length - 1] = r2(valor - partes.slice(0, -1).reduce((s, v) => s + v, 0));
  return partes;
}

export function orcadoRealizado(
  capitulos: readonly CapituloCusto[],
  real: CustoReal,
  comprometido: readonly Comprometido[],
  receita: { receita: number | null; receitaAteAgora: number | null },
): OrcadoRealizado {
  const linhas = new Map<ChaveLinha, LinhaOrcadoRealizado>();
  const nova = (chave: string, codigo: string | null, nome: string, grupo: GrupoCusto, orcado = 0): LinhaOrcadoRealizado =>
    ({ chave, codigo, nome, grupo, orcado, realizado: 0, comprometido: 0, projetado: 0, acima: false, consumido: null });
  for (const c of capitulos) linhas.set(c.id, nova(c.id, c.codigo, c.nome, grupoDe(c.grupo), r2(c.itens.reduce((s, i) => s + totalItem(i), 0))));
  const linha = (chave: string, nome: string, grupo: GrupoCusto) => { let l = linhas.get(chave); if (!l) { l = nova(chave, null, nome, grupo); linhas.set(chave, l); } return l; };

  // Onde cada produto está previsto (capítulo → o total previsto dele ali)
  const ondeProduto = new Map<string, { capId: string; peso: number }[]>();
  for (const c of capitulos) for (const i of c.itens) {
    if (!i.produtoId || (i.pessoas ?? null) !== null) continue;
    const l = ondeProduto.get(i.produtoId) ?? [];
    const k = l.find((x) => x.capId === c.id);
    if (k) k.peso += totalItem(i) || i.quantidade; else l.push({ capId: c.id, peso: totalItem(i) || i.quantidade });
    ondeProduto.set(i.produtoId, l);
  }
  const capsDoGrupo = (g: GrupoCusto) => capitulos.filter((c) => grupoDe(c.grupo) === g);
  type Campo = "realizado" | "comprometido";
  const porGrupo = (valor: number, g: GrupoCusto, campo: Campo) => {
    if (!valor) return;
    const caps = capsDoGrupo(g);
    if (!caps.length) { const l = linha(`fora:${g}`, `Fora da planilha · ${LABEL_GRUPO[g]}`, g); l[campo] = r2(l[campo] + valor); return; }
    ratear(valor, caps.map((c) => linhas.get(c.id)!.orcado)).forEach((v, k) => { const l = linhas.get(caps[k].id)!; l[campo] = r2(l[campo] + v); });
  };
  const porProduto = (valor: number, produtoId: string | null, campo: Campo) => {
    if (!valor) return;
    const onde = produtoId ? ondeProduto.get(produtoId) : undefined;
    if (!onde?.length) {
      if (produtoId) { const l = linha("nao-previsto", "Não previsto", "MATERIAL"); l[campo] = r2(l[campo] + valor); return; }
      return porGrupo(valor, "MATERIAL", campo);
    }
    ratear(valor, onde.map((o) => o.peso)).forEach((v, k) => { const l = linhas.get(onde[k].capId)!; l[campo] = r2(l[campo] + v); });
  };

  // Realizado
  for (const i of real.material.itens) porProduto(i.valor, i.produtoId, "realizado");
  for (const n of real.material.notasItens) porProduto(n.valor, n.produtoId, "realizado");
  porGrupo(real.material.despesas, "MATERIAL", "realizado");
  porGrupo(real.maoDeObra.valor, "MAO_DE_OBRA", "realizado");
  porGrupo(real.despesas, "INDIRETOS", "realizado");
  porGrupo(r2(real.servicos + real.contas.total), "TERCEIROS", "realizado");
  // Comprometido (pedidos abertos)
  for (const c of comprometido) { if (c.servico) porGrupo(r2(c.valor), "TERCEIROS", "comprometido"); else porProduto(r2(c.valor), c.produtoId, "comprometido"); }

  const lista = [...linhas.values()];
  for (const l of lista) {
    l.projetado = r2(Math.max(l.orcado, l.realizado + l.comprometido));
    l.acima = l.orcado > 0 && l.realizado > l.orcado;
    l.consumido = pct(l.realizado, l.orcado || null);
  }
  // A ordem: a planilha, e depois o que ficou fora dela
  const ordem = (l: LinhaOrcadoRealizado) => (linhas.has(l.chave) && capitulos.some((c) => c.id === l.chave) ? capitulos.findIndex((c) => c.id === l.chave) : 1000 + (l.chave === "nao-previsto" ? 0 : 1 + GRUPOS_CUSTO.indexOf(l.grupo)));
  lista.sort((a, b) => ordem(a) - ordem(b));

  const soma = (f: (l: LinhaOrcadoRealizado) => number, ls = lista) => r2(ls.reduce((s, l) => s + f(l), 0));
  const grupos = GRUPOS_CUSTO.map((g) => {
    const ls = lista.filter((l) => l.grupo === g);
    const orcado = soma((l) => l.orcado, ls), realizado = soma((l) => l.realizado, ls);
    return { grupo: g, rotulo: g === "TERCEIROS" ? "Terceiros e outros" : LABEL_GRUPO[g], orcado, realizado, comprometido: soma((l) => l.comprometido, ls), projetado: soma((l) => l.projetado, ls), acima: orcado > 0 && realizado > orcado };
  });
  const total = { orcado: soma((l) => l.orcado), realizado: soma((l) => l.realizado), comprometido: soma((l) => l.comprometido), projetado: soma((l) => l.projetado) };
  const rec = receita.receita, ate = receita.receitaAteAgora;
  return {
    capitulos: lista, grupos, total, receita: rec, receitaAteAgora: ate,
    margemPrevista: rec === null ? null : pct(rec - total.orcado, rec),
    // Sem nenhum custo lançado não há margem a mostrar (seria sempre 100%)
    margemReal: ate === null || ate <= 0 || total.realizado === 0 ? null : pct(ate - total.realizado, ate),
    margemProjetada: rec === null ? null : pct(rec - total.projetado, rec),
    acima: lista.filter((l) => l.acima).map((l) => ({ chave: l.chave, nome: l.nome, orcado: l.orcado, realizado: l.realizado, excesso: r2(l.realizado - l.orcado) })),
  };
}

/** A receita até agora: o medido (a obra que mede) ou a receita × o avanço físico */
export function receitaAteAgora(receita: number | null, medido: number | null, avanco: number | null): number | null {
  if (medido !== null) return r2(medido);
  if (receita === null || avanco === null) return null;
  return r2((receita * Math.max(0, Math.min(100, avanco))) / 100);
}
