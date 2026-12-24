import { prisma } from "@/lib/prisma";
import { custosNaData } from "@/lib/estoque/custo-na-data-server";
import { movimentosDasOs } from "@/lib/estoque/custo-os-server";
import { PREFIXO_VENDA } from "@/lib/estoque/regras";
import { kitsDosProdutos } from "@/lib/produtos/kit-server";
import { periodoInstanteBR } from "@/lib/fuso";
import type { ItemBruto } from "@/lib/financeiro/vendas-detalhe";

/**
 * O custo por unidade de cada produto vendido (CMV): o que ele custou ao sair do estoque pela venda ou pela OS dela
 * (lib/estoque/custo-os, igual à Margem). O que ainda não saiu vale o custo médio do dia da venda. O kit vale a soma dos
 * itens dele. null = produto sem custo.
 */
export async function custoDoVendido(empresaId: string, itens: readonly ItemBruto[]): Promise<(i: ItemBruto, dia: string) => number | null> {
  const produtos = itens.filter((i) => i.produtoId);
  if (!produtos.length) return () => null;
  const unicos = (l: (string | null | undefined)[]) => [...new Set(l.filter((x): x is string => !!x))];
  const orcamentos = unicos(produtos.map((i) => i.saiuPor?.orcamentoId));
  const [kits, ordens] = await Promise.all([
    kitsDosProdutos(empresaId, unicos(produtos.map((i) => i.produtoId))),
    orcamentos.length ? prisma.ordemServico.findMany({
      where: { empresaId, OR: [{ orcamentoOrigemId: { in: orcamentos } }, { orcamentos: { some: { orcamentoId: { in: orcamentos } } } }] },
      select: { id: true, orcamentoOrigemId: true, orcamentos: { select: { orcamentoId: true } } },
    }) : [],
  ]);
  const osDoOrcamento = new Map<string, string[]>();
  for (const os of ordens) for (const id of unicos([os.orcamentoOrigemId, ...os.orcamentos.map((o) => o.orcamentoId)])) osDoOrcamento.set(id, [...(osDoOrcamento.get(id) ?? []), os.id]);
  const refsDe = ({ saiuPor: s }: ItemBruto) => (!s ? [] : unicos([
    s.ordemServicoId, s.medicaoId && `${PREFIXO_VENDA}fat:${s.medicaoId}`, s.orcamentoId && `${PREFIXO_VENDA}orc:${s.orcamentoId}`, ...(s.orcamentoId ? osDoOrcamento.get(s.orcamentoId) ?? [] : []),
  ]));
  const [saidas, custo] = await Promise.all([
    movimentosDasOs(prisma, empresaId, { osIds: unicos(produtos.flatMap(refsDe)) }),
    custosNaData(empresaId, unicos(produtos.flatMap((i) => [i.produtoId, ...(kits.get(i.produtoId!)?.itens.map((k) => k.produtoId) ?? [])]))),
  ]);
  const saiu = new Map<string, { quantidade: number; valor: number }>();
  for (const s of saidas) {
    if (s.valor === null) continue;
    const k = `${s.osId}|${s.produtoId}`, a = saiu.get(k) ?? { quantidade: 0, valor: 0 };
    saiu.set(k, { quantidade: a.quantidade - s.quantidade, valor: a.valor + s.valor });
  }
  const unitario = (produtoId: string, refs: readonly string[], dia: string): number | null => {
    const total = refs.reduce((t, r) => { const s = saiu.get(`${r}|${produtoId}`); return s ? { quantidade: t.quantidade + s.quantidade, valor: t.valor + s.valor } : t; }, { quantidade: 0, valor: 0 });
    if (total.quantidade > 0.0005) return total.valor / total.quantidade;
    // O fim do dia da venda, em Brasília
    return custo(produtoId, { data: new Date(periodoInstanteBR(dia, dia)!.lt!.getTime() - 1) });
  };
  return (i, dia) => {
    if (!i.produtoId) return null;
    const kit = kits.get(i.produtoId), refs = refsDe(i);
    if (!kit) return unitario(i.produtoId, refs, dia);
    const partes = kit.itens.map((k) => { const c = unitario(k.produtoId, refs, dia); return c === null ? null : c * k.quantidade; }).filter((x): x is number => x !== null);
    return partes.length ? partes.reduce((a, b) => a + b, 0) : null;
  };
}
