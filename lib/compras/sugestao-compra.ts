/**
 * SUGESTÃO DO PEDIDO DE COMPRA (Princípio 9: sugere, não preenche no escuro).
 *
 * No pedido avulso (reposição), a tela oferece o que o estoque já sabe: os produtos **no mínimo ou
 * abaixo**, com quanto falta para voltar ao mínimo. Para cada um, quando o histórico permite, vem
 * também **de quem se comprou da última vez e por quanto**.
 *
 * Duas fontes, duas regras — e elas são diferentes de propósito:
 *  - QUAIS produtos: é fato do estoque (saldo ≤ mínimo), não palpite. Entra mesmo sem histórico. O que já está em pedido
 *    de reposição aberto conta como chegando: o produto coberto sai da lista e o coberto em parte pede só o resto.
 *  - FORNECEDOR e PREÇO: vêm do histórico e seguem a regra da casa, irmã das sugestões da OS (leva 5)
 *    e do item do orçamento (leva 6B): janela de JANELA_MESES meses, mínimo de MINIMO_COMPRAS compras
 *    distintas, e o preço é o da compra mais recente — nunca média. Sem isso, o produto aparece sem
 *    palpite de preço, e a tela diz que é compra nova.
 *
 * Nada é preenchido sozinho: a linha só entra no pedido quando a pessoa clica, e segue editável.
 */

import { situacaoEstoque } from "@/lib/estoque/regras";

export const JANELA_MESES = 6;
export const MINIMO_COMPRAS = 2;
/** Quantas a faixa mostra de início; o resto abre em Ver mais — no celular cada sugestão é uma linha */
export const MAXIMO_SUGESTOES = 6;

/** Um produto que o estoque marcou como no mínimo ou abaixo. */
export interface ProdutoEmFalta {
  produtoId: string;
  nome: string;
  unidade: string;
  saldo: number;
  estoqueMinimo: number;
  /** Com máximo no cadastro, a compra completa até ele; sem máximo, até o mínimo */
  estoqueMaximo?: number | null;
  /** Pedido para repor o estoque e ainda não recebido */
  aCaminho?: number;
}

/** Uma compra daquele produto (entrada por NF/compra), da mais nova para a mais antiga. */
export interface CompraDoHistorico {
  produtoId: string;
  /** Documento que trouxe a compra (nota); duas linhas da mesma nota são UMA compra */
  compraId: string;
  fornecedor: string | null;
  valorUnitario: number;
  data: Date;
}

export interface SugestaoCompra {
  produtoId: string;
  nome: string;
  unidade: string;
  saldo: number;
  estoqueMinimo: number;
  /** Quanto comprar para completar o estoque: até o máximo do cadastro ou, sem ele, até o mínimo, menos o que está a caminho */
  faltam: number;
  /** Quanto já está em pedido de reposição aberto */
  aCaminho: number;
  /** Último fornecedor e preço — só com histórico suficiente */
  fornecedor: string | null;
  valorUnitario: number | null;
  /** Em quantas compras distintas ele apareceu no período (o motivo que a tela mostra) */
  vezes: number;
}

/** Um produto escolhido para comprar, como item da compra nova */
export interface ProdutoParaComprar { produtoId: string; descricao: string; unidade: string; quantidade: number; valor: number | null }

/** A compra nova já com estes produtos (Situação do estoque › Comprar) */
export const MAX_PRODUTOS_COMPRAR = 100;
export const hrefComprar = (produtoIds: readonly string[]) => `/compras/pedidos/novo?produtos=${produtoIds.slice(0, MAX_PRODUTOS_COMPRAR).map(encodeURIComponent).join(",")}`;

/** O instante a partir do qual o histórico conta (janela móvel de JANELA_MESES). */
export function inicioDaJanela(agora: Date = new Date()): Date {
  const d = new Date(agora);
  d.setMonth(d.getMonth() - JANELA_MESES);
  return d;
}

/** Quanto falta para completar o estoque: até o máximo, se houver; senão, até o mínimo (saldo negativo conta a dívida inteira). */
export function faltaParaOMinimo(p: Pick<ProdutoEmFalta, "saldo" | "estoqueMinimo" | "estoqueMaximo" | "aCaminho">): number {
  const falta = Math.max(p.estoqueMinimo, p.estoqueMaximo ?? 0) - p.saldo - (p.aCaminho ?? 0);
  return falta > 0 ? Math.round(falta * 1000) / 1000 : 0;
}

/**
 * Monta a sugestão: os produtos em falta (do mais crítico para o menos) com o último fornecedor e
 * preço de quem tem histórico suficiente. Lista vazia = a tela não mostra nada.
 */
export function sugestoesDeCompra(
  emFalta: readonly ProdutoEmFalta[],
  compras: readonly CompraDoHistorico[],
  opcoes: { minimo?: number; maximo?: number } = {},
): SugestaoCompra[] {
  const minimo = opcoes.minimo ?? MINIMO_COMPRAS;
  const maximo = opcoes.maximo ?? MAXIMO_SUGESTOES;

  const porProduto = new Map<string, { documentos: Set<string>; recente: CompraDoHistorico }>();
  for (const c of compras) {
    if (!(c.valorUnitario > 0)) continue;
    const atual = porProduto.get(c.produtoId);
    if (!atual) { porProduto.set(c.produtoId, { documentos: new Set([c.compraId]), recente: c }); continue; }
    atual.documentos.add(c.compraId);
    if (c.data.getTime() > atual.recente.data.getTime()) atual.recente = c;
  }

  return emFalta
    .filter((p) => !p.aCaminho || (situacaoEstoque(p.saldo + p.aCaminho, p.estoqueMinimo) !== "ok" && faltaParaOMinimo(p) > 0))
    .map<SugestaoCompra>((p) => {
      const h = porProduto.get(p.produtoId);
      const vezes = h ? h.documentos.size : 0;
      const temHistorico = vezes >= minimo;
      return {
        produtoId: p.produtoId,
        nome: p.nome,
        unidade: p.unidade,
        saldo: p.saldo,
        estoqueMinimo: p.estoqueMinimo,
        faltam: faltaParaOMinimo(p),
        aCaminho: p.aCaminho ?? 0,
        fornecedor: temHistorico ? h!.recente.fornecedor : null,
        valorUnitario: temHistorico ? h!.recente.valorUnitario : null,
        vezes,
      };
    })
    // o mais crítico primeiro: quem está negativo, depois quem falta mais
    .sort((a, b) => a.saldo - b.saldo || b.faltam - a.faltam || a.nome.localeCompare(b.nome, "pt-BR"))
    .slice(0, maximo);
}

/** O texto que a tela mostra para explicar de onde veio o preço. */
export function motivoDoPreco(s: Pick<SugestaoCompra, "vezes">): string {
  return `${s.vezes} compras nos últimos ${JANELA_MESES} meses`;
}

/**
 * Sem preço sugerido, o rótulo e a dica dizem o porquê (cobertura do operacional VO-21): "compra nova" só quando
 * não houve compra no período; com menos compras que o mínimo, a sugestão dizia "compra nova" e "Sem compra
 * registrada" de um produto comprado há um mês (o pedido mostrava a última compra logo depois).
 */
export function semPrecoSugerido(s: Pick<SugestaoCompra, "vezes">, minimo = MINIMO_COMPRAS): { rotulo: string; dica: string } {
  if (s.vezes <= 0) return { rotulo: "compra nova", dica: `Sem compra registrada nos últimos ${JANELA_MESES} meses` };
  const compras = s.vezes === 1 ? "1 compra" : `${s.vezes} compras`;
  return { rotulo: "sem preço sugerido", dica: `${compras} nos últimos ${JANELA_MESES} meses: o preço sugerido pede ${minimo} ou mais` };
}
