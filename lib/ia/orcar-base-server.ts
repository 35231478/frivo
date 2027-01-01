/**
 * Frivo IA, "Orçamento pela conversa": em quais orçamentos anteriores o cartão se baseia. Só leitura.
 *
 * Vale o preço do orçamento mais recente com o mesmo item, primeiro os do mesmo cliente. Conta só o que chegou ao
 * cliente e não foi recusado (enviado, aprovado ou convertido), dos últimos JANELA_BASE_MESES. Fica fora:
 *  - o que a pessoa não vê ("Ver só os próprios" e quem não tem Orçamentos › Visualizar);
 *  - o preço de cliente com tabela própria, quando o orçamento novo é de outro cliente: é preço de contrato;
 *  - a linha com total digitado à mão e a de outra regra de cobrança de materiais: o unitário não é comparável.
 */
import type { CobrancaMateriais } from "@prisma/client";
import { comEscopo, filtroOrcamentos } from "@/lib/escopo/proprios";
import { round2 } from "@/lib/arredondar";
import { chaveDiaCivil, chaveDiaBR } from "@/lib/fuso";
import type { ContextoIA } from "@/lib/ia/base";
import type { BaseDoPreco, TipoItemOrcar } from "@/lib/ia/orcar";
import { chaveDoItem } from "@/lib/orcamentos/sugestoes-itens";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";

export const JANELA_BASE_MESES = 12;
const MAX_LINHAS = 2000;

/** As condições do orçamento de onde o preço veio */
export interface CondicoesAnteriores { prazo: string; garantiaServico: string; garantiaPecas: string }
export interface LinhaAnterior extends BaseDoPreco { doCliente: boolean; condicoes: CondicoesAnteriores }
export type ItemProcurado = { tipo: TipoItemOrcar; catalogoId: string | null; descricao: string };

/** "Troca do quadro" e "troca de quadro" são o mesmo item escrito à mão */
const PREPOSICAO = /^(?:de|d[ao]s?|em|n[ao]s?|para|com|e|[ao]s?)$/i;
const palavrasEscritas = (s: string) => s.trim().split(/\s+/).filter((p) => !PREPOSICAO.test(p));
export const chaveDaBase = (i: ItemProcurado) => chaveDoItem(i.catalogoId ? i : { ...i, descricao: palavrasEscritas(i.descricao).join(" ") });

/** O último preço de cada item, pela chave do item (chaveDaBase) */
export async function basesDosItens(ctx: ContextoIA, clienteId: string | null, itens: readonly ItemProcurado[], regra: CobrancaMateriais): Promise<Map<string, LinhaAnterior>> {
  const bases = new Map<string, LinhaAnterior>();
  if (!itens.length || !pode(ctx.permissoes, "orcamentos", "visualizar", ctx.role)) return bases;
  const desde = new Date(ctx.agora ?? new Date());
  desde.setMonth(desde.getMonth() - JANELA_BASE_MESES);

  const doTipo = (tipo: TipoItemOrcar) => itens.filter((i) => i.tipo === tipo);
  const quais = (l: ItemProcurado[], coluna: "servicoId" | "produtoId") => [
    { [coluna]: { in: l.flatMap((i) => i.catalogoId ?? []) } },
    ...l.filter((i) => !i.catalogoId && palavrasEscritas(i.descricao).length).map((i) => ({ [coluna]: null, AND: palavrasEscritas(i.descricao).map((p) => ({ descricao: { contains: p, mode: "insensitive" as const } })) })),
  ];
  const orcamento = {
    select: { id: true, codigo: true, clienteId: true, dataOrcamento: true, criadoEm: true, prazoExecucao: true, garantiaServico: true, garantiaPecas: true, cliente: { select: { nome: true, nomeFantasia: true } } },
  } as const;
  const linhasDe = async (doCliente: boolean) => {
    const dele = comEscopo({
      empresaId: ctx.empresaId, tipo: "COMUM" as const, status: { in: ["ENVIADO" as const, "APROVADO" as const, "CONVERTIDA" as const] }, criadoEm: { gte: desde },
      ...(doCliente ? { clienteId: clienteId! } : { ...(clienteId && { clienteId: { not: clienteId } }), cliente: { tabelaPrecoId: null } }),
    }, filtroOrcamentos({ id: ctx.usuarioId, role: ctx.role, permissoes: ctx.permissoes }));
    const comum = { valorUnitario: { gt: 0 } }, ordem = { orderBy: [{ orcamento: { criadoEm: "desc" as const } }, { ordem: "asc" as const }], take: MAX_LINHAS };
    const servicos = doTipo("SERVICO"), produtos = doTipo("PRODUTO");
    const [s, p] = await Promise.all([
      servicos.length ? prisma.orcamentoServico.findMany({ where: { ...comum, valorManual: false, OR: quais(servicos, "servicoId"), orcamento: { AND: [dele, { cobrancaMateriais: regra }] } }, select: { servicoId: true, descricao: true, quantidade: true, valorUnitario: true, valorBase: true, orcamento }, ...ordem }) : [],
      produtos.length ? prisma.orcamentoProduto.findMany({ where: { ...comum, materialId: null, OR: quais(produtos, "produtoId"), orcamento: dele }, select: { produtoId: true, descricao: true, valorUnitario: true, orcamento }, ...ordem }) : [],
    ]);
    return [
      // O unitário gravado já leva os metros e materiais a mais daquele orçamento: vale o valor antes deles
      ...s.map((l) => ({ ...l, preco: l.valorBase !== null && Number(l.quantidade) > 0 ? round2(Number(l.valorBase) / Number(l.quantidade)) : Number(l.valorUnitario), chave: chaveDaBase({ tipo: "SERVICO", catalogoId: l.servicoId, descricao: l.descricao }) })),
      ...p.map((l) => ({ ...l, preco: Number(l.valorUnitario), chave: chaveDaBase({ tipo: "PRODUTO", catalogoId: l.produtoId, descricao: l.descricao }) })),
    ].filter((l) => l.preco > 0).map((l) => ({ ...l, doCliente }));
  };
  // Os do cliente primeiro: o de outro cliente só entra onde ele não tem
  for (const l of [...(clienteId ? await linhasDe(true) : []), ...await linhasDe(false)]) {
    if (bases.has(l.chave)) continue;
    const o = l.orcamento;
    bases.set(l.chave, {
      id: o.id, codigo: o.codigo, data: o.dataOrcamento ? chaveDiaCivil(o.dataOrcamento) : chaveDiaBR(o.criadoEm), cliente: l.doCliente ? "" : o.cliente.nomeFantasia || o.cliente.nome, preco: l.preco,
      doCliente: l.doCliente, condicoes: { prazo: o.prazoExecucao?.trim() ?? "", garantiaServico: o.garantiaServico?.trim() ?? "", garantiaPecas: o.garantiaPecas?.trim() ?? "" },
    });
  }
  return bases;
}

/** O orçamento de onde vêm prazo e garantia: o do mesmo cliente, o que cobre mais itens e o mais recente */
export function basePrincipal(bases: readonly LinhaAnterior[]): LinhaAnterior | null {
  const vezes = new Map<string, number>();
  for (const b of bases) vezes.set(b.id, (vezes.get(b.id) ?? 0) + 1);
  return [...bases].sort((a, b) => Number(b.doCliente) - Number(a.doCliente) || vezes.get(b.id)! - vezes.get(a.id)! || b.data.localeCompare(a.data))[0] ?? null;
}
