/**
 * PROJETOS / OBRAS (D-52) — trazer do orçamento de origem os itens das planilhas da obra: as regras PURAS (sem banco,
 * sem React). Cada grupo do orçamento (Serviços, Produtos, Despesas) vira um capítulo. Repetir não duplica: o item que
 * já está na planilha é reconhecido pela descrição (na de custo, também pelo produto do catálogo) e fica de fora.
 * O servidor está em planilha-orcamento-server.ts e a janela em components/projetos/planilha-orcamento.tsx.
 */
import { round2 as r2 } from "@/lib/arredondar";
import { totalItem, type CapituloGrade, type GrupoCusto, type ItemGrade, type Planilha } from "@/lib/projetos/planilha";

const r4 = (n: number) => Math.round(n * 10000) / 10000;

/** Uma linha do orçamento (serviço, produto ou despesa) já em número */
export interface LinhaOrcamento {
  descricao: string; quantidade: number; valorUnitario: number; valorTotal: number;
  codigo?: string | null; unidade?: string | null; produtoId?: string | null;
}
/** O material que vai dentro de um serviço (não tem preço para o cliente; interessa ao custo) */
export interface MaterialOrcado { descricao: string; unidade: string | null; quantidade: number; custoUnit: number | null; produtoId: string | null; codigo?: string | null }
export interface OrcamentoOrigem {
  servicos: readonly LinhaOrcamento[]; produtos: readonly LinhaOrcamento[]; despesas: readonly LinhaOrcamento[]; materiais: readonly MaterialOrcado[];
}
export interface GrupoTrazido { nome: string; grupo: GrupoCusto | null; itens: ItemGrade[] }

const item = (d: Partial<ItemGrade> & Pick<ItemGrade, "descricao" | "quantidade" | "valorUnitario">): ItemGrade => ({
  id: null, codigo: null, unidade: null, etapaId: null, produtoId: null, cargoId: null, pessoas: null, dias: null, custoDiaOrigem: null, ...d,
  descricao: d.descricao.trim().slice(0, 500),
});

/** O preço que leva ao total da linha do orçamento (o serviço com ajuste de materiais não fecha em unitário × quantidade) */
export function precoDaLinha(l: Pick<LinhaOrcamento, "quantidade" | "valorUnitario" | "valorTotal">): number {
  if (!(l.quantidade > 0) || r2(l.quantidade * l.valorUnitario) === r2(l.valorTotal)) return r4(l.valorUnitario);
  return r4(l.valorTotal / l.quantidade);
}

/**
 * Os capítulos que o orçamento oferece para a planilha. Contrato: serviços, produtos e despesas com o preço vendido.
 * Custo: os produtos e os materiais dos serviços com o custo do catálogo (o mesmo produto numa linha só) e as despesas;
 * os serviços não entram, porque a mão de obra da planilha de custo é por função.
 */
export function gruposDoOrcamento(planilha: Planilha, o: OrcamentoOrigem, custos: Readonly<Record<string, number>> = {}): GrupoTrazido[] {
  const venda = (l: LinhaOrcamento) => item({ codigo: l.codigo ?? null, descricao: l.descricao, unidade: l.unidade ?? null, quantidade: r4(l.quantidade), valorUnitario: precoDaLinha(l) });
  if (planilha === "CONTRATO") {
    return [
      { nome: "Serviços", grupo: null, itens: o.servicos.map(venda) },
      { nome: "Produtos", grupo: null, itens: o.produtos.map(venda) },
      { nome: "Despesas", grupo: null, itens: o.despesas.map(venda) },
    ].filter((g) => g.itens.length);
  }
  const porProduto = new Map<string, ItemGrade>();
  const materiais: ItemGrade[] = [];
  const juntar = (m: { descricao: string; unidade?: string | null; quantidade: number; produtoId?: string | null; codigo?: string | null }, custoGravado: number | null) => {
    if (!(m.quantidade > 0)) return;
    const ja = m.produtoId ? porProduto.get(m.produtoId) : undefined;
    if (ja) { ja.quantidade = r4(ja.quantidade + m.quantidade); return; }
    const novo = item({
      codigo: m.codigo ?? null, descricao: m.descricao, unidade: m.unidade ?? null, quantidade: r4(m.quantidade),
      valorUnitario: r4((m.produtoId ? custos[m.produtoId] : undefined) ?? custoGravado ?? 0), produtoId: m.produtoId ?? null,
    });
    materiais.push(novo);
    if (m.produtoId) porProduto.set(m.produtoId, novo);
  };
  for (const p of o.produtos) juntar(p, null);
  for (const m of o.materiais) juntar(m, m.custoUnit);
  return [
    { nome: "Produtos", grupo: "MATERIAL" as const, itens: materiais },
    { nome: "Despesas", grupo: "INDIRETOS" as const, itens: o.despesas.map(venda) },
  ].filter((g) => g.itens.length);
}

/* ───────── sem duplicar ao repetir ───────── */

export const nomeIgual = (s: string | null | undefined) => (s ?? "").trim().replace(/\s+/g, " ").toLowerCase();
/** O que já está na planilha (a que está na tela, com o que ainda não foi salvo) */
export interface ItemNaPlanilha { descricao: string; produtoId?: string | null; origem?: string | null }

/**
 * Quais itens do orçamento já estão na planilha, na mesma forma dos grupos. Cada linha da planilha responde por uma do
 * orçamento: duas linhas iguais no orçamento pedem duas na planilha. O produto do catálogo repartido entre etapas
 * (várias linhas do mesmo produto) responde pelo produto inteiro. O item de aditivo não conta: não veio do orçamento.
 */
export function jaNaPlanilha(grupos: readonly GrupoTrazido[], atuais: readonly ItemNaPlanilha[]): boolean[][] {
  const daVenda = atuais.filter((a) => a.origem !== "ADITIVO");
  const produtos = new Set(daVenda.map((a) => a.produtoId).filter((x): x is string => !!x));
  const nomes = new Map<string, number>();
  for (const a of daVenda) { const k = nomeIgual(a.descricao); if (k) nomes.set(k, (nomes.get(k) ?? 0) + 1); }
  return grupos.map((g) => g.itens.map((i) => {
    if (i.produtoId && produtos.has(i.produtoId)) return true;
    const k = nomeIgual(i.descricao), n = nomes.get(k) ?? 0;
    if (n > 0) nomes.set(k, n - 1);
    return n > 0;
  }));
}

/** Os grupos só com os itens marcados (a chave é "grupo-item"), sem o grupo que ficou vazio */
export function soMarcados(grupos: readonly GrupoTrazido[], marcados: ReadonlySet<string>): GrupoTrazido[] {
  return grupos.map((g, gi) => ({ ...g, itens: g.itens.filter((_, ii) => marcados.has(`${gi}-${ii}`)) })).filter((g) => g.itens.length);
}

/**
 * Onde cada grupo entra: no capítulo que já tem o nome dele (e, no custo, o mesmo grupo do resultado) ou num capítulo novo
 * (índice null). Assim, trazer de novo completa o capítulo em vez de criar outro igual.
 */
export function capituloDoGrupo(g: GrupoTrazido, caps: readonly { nome: string; grupo: string | null }[]): number | null {
  const i = caps.findIndex((c) => nomeIgual(c.nome) === nomeIgual(g.nome) && (g.grupo === null || (c.grupo ?? "MATERIAL") === g.grupo));
  return i < 0 ? null : i;
}
export const comoCapitulo = (g: GrupoTrazido): CapituloGrade => ({ id: null, codigo: null, nome: g.nome, grupo: g.grupo, itens: g.itens });
export const totalDosGrupos = (gs: readonly GrupoTrazido[]) => r2(gs.reduce((s, g) => s + g.itens.reduce((t, i) => t + totalItem(i), 0), 0));
