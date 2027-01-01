import { prisma } from "@/lib/prisma";
import type { ConteudoProposta } from "@/lib/ia/acoes-token";
import type { ContextoIA } from "@/lib/ia/base";
import type { FeitoIA } from "@/lib/ia/proposta";
import type { ItemDaCompra } from "@/lib/ia/ferramentas-compra";
import { notaNoHistorico } from "@/lib/ia/nota-historico-server";
import { faltantesDaOs } from "@/lib/compras/faltantes-os-server";
import { POST as criarPedido } from "@/app/api/pedidos-compra/route";
import type { NextRequest } from "next/server";

/**
 * Frivo IA: o Confirmar do pedido de compra, pela rota da tela (permissão, escopo, módulo, número e histórico são os
 * dela). A quantidade que veio da falta é conferida de novo: se outra pessoa já pediu a peça, nada é gravado.
 */
type Execucao = { ok: true; feito: FeitoIA; registro: string } | { ok: false; erro: string; status: number };
interface Ajuda { pedido: (caminho: string, metodo: string, dados: unknown) => NextRequest; erroDa: (r: Response) => Promise<string>; nota: string }

export async function executarCompra(c: ConteudoProposta, ctx: ContextoIA, a: Ajuda): Promise<Execucao | null> {
  if (c.tipo !== "pedir_compra") return null;
  const d = c.dados as { ordemServicoId: string | null; itens: ItemDaCompra[]; corpo: Record<string, unknown> };
  const daFalta = d.itens.filter((x) => x.daFalta);
  if (d.ordemServicoId && daFalta.length) {
    const agora = (await faltantesDaOs(ctx.empresaId, d.ordemServicoId)) ?? [];
    const mudou = daFalta.find((x) => agora.find((f) => f.produtoId === x.produtoId)?.aSolicitar !== x.quantidade);
    if (mudou) return { ok: false, erro: `O que falta de ${mudou.descricao} mudou depois que o cartão foi preparado. Peça de novo no chat.`, status: 409 };
  }
  const r = await criarPedido(a.pedido("/api/pedidos-compra", "POST", {
    ...d.corpo, ...(d.ordemServicoId && { ordemServicoId: d.ordemServicoId }),
    itens: d.itens.map(({ produtoId, descricao, quantidade, unidade, valorEstimado }) => ({ produtoId, descricao, quantidade, unidade, ...(valorEstimado !== undefined && { valorEstimado }) })),
  }));
  if (!r.ok) return { ok: false, erro: await a.erroDa(r), status: r.status };
  const { id, numero } = await r.json() as { id: string; numero: string };
  const n = d.itens.length, texto = `Pedido de compra ${numero} solicitado, com ${n === 1 ? "1 item" : `${n} itens`}.`;
  if (d.ordemServicoId) {
    const os = await prisma.ordemServico.findFirst({ where: { id: d.ordemServicoId, empresaId: ctx.empresaId }, select: { id: true } });
    if (os) await notaNoHistorico(os.id, ctx, `${texto} ${a.nota}`);
  }
  return { ok: true, feito: { texto, href: `/compras/pedidos/${id}` }, registro: id };
}
