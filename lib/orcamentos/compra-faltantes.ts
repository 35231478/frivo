/**
 * Orçamento, leva C — "Solicitar compra dos faltantes". Regras PURAS (sem banco).
 *
 * NECESSIDADE — por PRODUTO, somando o orçamento inteiro: as linhas de produto digitadas e os materiais das linhas de
 * serviço (inclusos e peças). A peça "venda à parte" vira também uma linha de produto derivada (materialId): ela entra
 * UMA vez, pelo material. Produto que não controla estoque não entra (não há disponível para comparar).
 *
 * FALTA — a MESMA regra da leva B (lib/orcamentos/estoque-margem → faltaNoEstoque): necessidade − disponível, onde o
 * disponível é o saldo do produto (já líquido das reservas da OS). O que a OS deste orçamento já separou ou usou, e o que
 * a venda faturada já tirou, saiu do saldo PARA este orçamento: abate a necessidade, senão a mesma peça faltaria de novo.
 *
 * IDEMPOTENTE — o que já está em pedido de compra ABERTO deste orçamento conta como "já solicitado" e sai do que falta
 * pedir. Sem nada a pedir: nada nasce. Com algo a pedir e um pedido deste orçamento ainda "Solicitado" (não foi ao
 * fornecedor): o que falta ENTRA NELE (não duplica). Só se todos os abertos já estão em cotação nasce um pedido novo,
 * e só com a diferença.
 */
import { faltaNoEstoque } from "@/lib/orcamentos/estoque-margem";
import { pedidoEncerrado } from "@/lib/compras/pedido";

const n = (v: unknown) => { const x = typeof v === "number" ? v : Number(v ?? NaN); return Number.isFinite(x) ? x : 0; };
const arred = (v: number) => Math.round(v * 1000) / 1000;

export interface LinhaProdutoOrcamento { produtoId?: string | null; quantidade: unknown; materialId?: string | null }
export interface LinhaMaterialOrcamento { produtoId?: string | null; quantidade: unknown }

/** Quanto o orçamento usa de cada produto (produtos digitados + materiais; peça derivada só pelo material). */
export function necessidadePorProduto(itens: { produtos: readonly LinhaProdutoOrcamento[]; materiais: readonly LinhaMaterialOrcamento[] }): Map<string, number> {
  const m = new Map<string, number>();
  const somar = (id: string | null | undefined, q: unknown) => {
    const qtd = n(q);
    if (!id || qtd <= 0) return;
    m.set(id, arred((m.get(id) ?? 0) + qtd));
  };
  for (const p of itens.produtos) if (!p.materialId) somar(p.produtoId, p.quantidade);
  for (const x of itens.materiais) somar(x.produtoId, x.quantidade);
  return m;
}

export interface ProdutoEstoque { id: string; nome: string; unidade: string; controlaEstoque: boolean; disponivel: number }
export interface PedidoAbertoResumo { id: string; numero: string; status: string; itens: { produtoId: string | null; quantidade: unknown }[] }

export interface Faltante {
  produtoId: string;
  descricao: string;
  unidade: string;
  necessario: number;
  disponivel: number;
  /** o que ainda não saiu para este orçamento − disponível (o que o estoque não cobre) */
  falta: number;
  /** já pedido em pedidos de compra abertos deste orçamento e ainda não recebido */
  solicitado: number;
  /** o que ainda falta pedir (falta − solicitado, nunca negativo) */
  aSolicitar: number;
  /** os pedidos abertos deste orçamento que já têm este produto */
  pedidos: { id: string; numero: string; status: string }[];
}

/** O que já saiu do estoque para este orçamento: `reservado` espera na separação da OS, `usado` não volta */
export interface SaidaDoOrcamento { reservado: number; usado: number }

/** Os produtos do orçamento que o estoque não cobre, com o que já foi pedido e o que ainda falta pedir. */
export function faltantesDoOrcamento(
  necessidade: ReadonlyMap<string, number>,
  produtos: readonly ProdutoEstoque[],
  pedidos: readonly PedidoAbertoResumo[],
  saiu: ReadonlyMap<string, SaidaDoOrcamento> = new Map(),
): Faltante[] {
  const abertos = pedidos.filter((p) => !pedidoEncerrado(p.status));
  const r: Faltante[] = [];
  for (const p of produtos) {
    if (!p.controlaEstoque) continue;
    const necessario = necessidade.get(p.id) ?? 0;
    const { reservado, usado } = saiu.get(p.id) ?? { reservado: 0, usado: 0 };
    // Tudo já usado: o saldo negativo que ficou é acerto de estoque, não falta deste orçamento
    if (arred(necessario - usado) <= 0) continue;
    const resta = Math.max(0, arred(necessario - usado - reservado));
    // Tudo reservado com o saldo negativo: falta a parte da reserva que não existia, nunca mais do que ela
    const falta = resta > 0 ? faltaNoEstoque(resta, p.disponivel) ?? 0 : Math.min(arred(necessario - usado), Math.max(0, -p.disponivel));
    if (falta <= 0) continue;
    const comEle = abertos.filter((pc) => pc.itens.some((i) => i.produtoId === p.id && n(i.quantidade) > 0));
    const solicitado = arred(comEle.reduce((s, pc) => s + pc.itens.filter((i) => i.produtoId === p.id).reduce((a, i) => a + n(i.quantidade), 0), 0));
    r.push({
      produtoId: p.id, descricao: p.nome, unidade: p.unidade || "un", necessario, disponivel: p.disponivel, falta, solicitado,
      aSolicitar: Math.max(0, arred(falta - solicitado)),
      pedidos: comEle.map((pc) => ({ id: pc.id, numero: pc.numero, status: pc.status })),
    });
  }
  return r.sort((a, b) => a.descricao.localeCompare(b.descricao, "pt-BR"));
}

export type PlanoSolicitacao =
  | { acao: "nada"; pedidos: { id: string; numero: string }[] }
  | { acao: "acrescentar"; pedidoId: string; itens: { produtoId: string; descricao: string; unidade: string; quantidade: number }[] }
  | { acao: "criar"; itens: { produtoId: string; descricao: string; unidade: string; quantidade: number }[] };

/**
 * O que fazer ao clicar: nada (tudo já pedido), acrescentar no pedido deste orçamento que ainda está "Solicitado"
 * (o mais recente), ou criar um pedido novo com o que falta pedir.
 */
export function planoDaSolicitacao(faltantes: readonly Faltante[], pedidos: readonly PedidoAbertoResumo[]): PlanoSolicitacao {
  const itens = faltantes.filter((f) => f.aSolicitar > 0).map((f) => ({ produtoId: f.produtoId, descricao: f.descricao, unidade: f.unidade, quantidade: f.aSolicitar }));
  if (!itens.length) {
    const ids = new Map<string, { id: string; numero: string }>();
    for (const f of faltantes) for (const p of f.pedidos) ids.set(p.id, { id: p.id, numero: p.numero });
    return { acao: "nada", pedidos: [...ids.values()] };
  }
  const solicitado = pedidos.find((p) => p.status === "SOLICITADO");
  if (solicitado) return { acao: "acrescentar", pedidoId: solicitado.id, itens };
  return { acao: "criar", itens };
}

/** A observação de origem do pedido criado aqui (aparece no pedido e no PDF interno do comprador). */
export const observacaoDeOrigem = (codigoOrcamento: string) => `Gerado do orçamento ${codigoOrcamento}: itens sem estoque suficiente.`;

/**
 * Status do orçamento em que a ação faz sentido. Anotações 01/12: só DEPOIS que o cliente aprova (aprovado ou já
 * convertido em contrato) — antes disso não há compra a fazer; quem orça vê só o disponível, discreto, na edição.
 */
export const orcamentoAceitaSolicitacao = (status: string) => status === "APROVADO" || status === "CONVERTIDA";
