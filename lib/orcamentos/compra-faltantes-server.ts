/**
 * Orçamento, leva C — o lado do servidor da "compra dos faltantes" (regras em lib/orcamentos/compra-faltantes).
 *
 * - Quem pode: a MESMA regra do POST /api/pedidos-compra para um pedido com origem no orçamento — Compras › gerenciar
 *   ou Orçamentos › editar (`podeSolicitarCompraDoOrcamento`).
 * - Módulos: só com Compras E Estoque ligados (`compraFaltantesLigada`); desligado, a tela some (nunca 403).
 * - O pedido nasce no estado inicial do fluxo de compras (SOLICITADO), ligado ao orçamento e à OS gerada dele (se
 *   houver), com a observação de origem, cada produto faltante na quantidade que falta e o valor estimado pela
 *   última compra ou pelo custo do cadastro; quem não vê custo de compra pede sem valor estimado (`comCusto`).
 * - Idempotente e seguro contra clique duplo: tudo numa transação com uma trava por orçamento.
 */
import type { Prisma } from "@prisma/client";
import { abrirKits } from "@/lib/produtos/kit-server";
import { prisma } from "@/lib/prisma";
import { pode, type Permissoes } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";
import { arred, PREFIXO_VENDA } from "@/lib/estoque/regras";
import { estimadosDosFaltantes, proximoNumeroPedido, registrarEventoPedido } from "@/lib/compras/pedido-server";
import { pedidoEncerrado } from "@/lib/compras/pedido";
import { aplicarMedidas, mudarQuantidade } from "@/lib/compras/item-medida-server";
import { recebidoDoItem } from "@/lib/compras/recebimento-calc";
import {
  faltantesDoOrcamento, necessidadePorProduto, observacaoDeOrigem, orcamentoAceitaSolicitacao, planoDaSolicitacao,
  type Faltante, type PedidoAbertoResumo, type SaidaDoOrcamento,
} from "@/lib/orcamentos/compra-faltantes";

type Db = Prisma.TransactionClient | typeof prisma;
type Usuario = { id: string; empresaId: string; permissoes?: unknown; role?: string | null };

/** Quem pode pedir a compra pelo orçamento: a mesma regra do POST de pedido com origem no orçamento. */
export function podeSolicitarCompraDoOrcamento(u: Pick<Usuario, "permissoes" | "role">): boolean {
  const p = u.permissoes as Permissoes;
  return pode(p, "compras", "gerenciar", u.role ?? undefined) || pode(p, "orcamentos", "editar", u.role ?? undefined);
}

/** A ação existe só com Compras E Estoque ligados (sem Estoque não há disponível; sem Compras, não há pedido). */
export async function compraFaltantesLigada(empresaId: string): Promise<boolean> {
  const [compras, estoque] = await Promise.all([temModulo(empresaId, "compras"), temModulo(empresaId, "estoque")]);
  return compras && estoque;
}

export interface SituacaoFaltantes {
  orcamento: { id: string; codigo: string; status: string; osGeradaId: string | null };
  faltantes: Faltante[];
  abertos: PedidoAbertoResumo[];
}

/**
 * O que já saiu do saldo para este orçamento: a separação e o consumo das OS dele, o material de campo fora da separação
 * e a venda faturada sem OS (o razão dela, lib/estoque/venda-server).
 */
async function saidasDoOrcamento(empresaId: string, orcamentoId: string, db: Db): Promise<Map<string, SaidaDoOrcamento>> {
  const daOs = { ordemServico: { empresaId, OR: [{ orcamentoOrigemId: orcamentoId }, { orcamentos: { some: { orcamentoId } } }] } } satisfies Prisma.OsMaterialWhereInput;
  const [materiais, campo, vendas] = await Promise.all([
    db.osMaterial.findMany({ where: { ...daOs, produtoId: { not: null } }, select: { produtoId: true, quantidadeSeparada: true, quantidadeConsumida: true, quantidadeDevolvida: true } }),
    db.atividadeMaterial.findMany({ where: { ...daOs, produtoId: { not: null }, removidoEm: null, osMaterialId: null, baixado: { gt: 0 } }, select: { produtoId: true, baixado: true } }),
    db.movimentacaoEstoque.groupBy({ by: ["produtoId"], where: { empresaId, refId: `${PREFIXO_VENDA}orc:${orcamentoId}` }, _sum: { quantidade: true } }),
  ]);
  const r = new Map<string, SaidaDoOrcamento>();
  const somar = (id: string, reservado: number, usado: number) => {
    const s = r.get(id) ?? { reservado: 0, usado: 0 };
    r.set(id, { reservado: arred(s.reservado + reservado), usado: arred(s.usado + usado) });
  };
  for (const m of materiais) {
    const usado = Number(m.quantidadeConsumida);
    somar(m.produtoId!, Math.max(0, Number(m.quantidadeSeparada) - usado - Number(m.quantidadeDevolvida)), usado);
  }
  for (const c of campo) somar(c.produtoId!, 0, Number(c.baixado));
  // A venda baixa o saldo ao faturar, com ou sem a peça na prateleira: conta como reserva até o saldo cobrir
  for (const v of vendas) somar(v.produtoId, Math.max(0, -Number(v._sum.quantidade ?? 0)), 0);
  return r;
}

/** Os pedidos de compra em aberto. De cada um conta só o que ainda não chegou: o recebido já está no saldo (ou saiu para a OS) */
export async function pedidosAbertos(where: Prisma.PedidoCompraInternoWhereInput & { empresaId: string }, db: Db = prisma): Promise<PedidoAbertoResumo[]> {
  const pedidos = await db.pedidoCompraInterno.findMany({
    where: { ...where, empresaId: where.empresaId },
    orderBy: { criadoEm: "desc" },
    select: { id: true, numero: true, status: true, itens: { select: { id: true, produtoId: true, quantidade: true, vinculos: { select: { quantidade: true } }, recebimentos: { select: { quantidade: true, quantidadeDevolvida: true } } } } },
  });
  await aplicarMedidas(db, pedidos.flatMap((p) => p.itens));
  return pedidos.filter((p) => !pedidoEncerrado(p.status)).map((p) => ({
    id: p.id, numero: p.numero, status: p.status, itens: p.itens.map((i) => ({ produtoId: i.produtoId, quantidade: Math.max(0, arred(Number(i.quantidade) - recebidoDoItem(i))) })),
  }));
}

/** O que falta no estoque para este orçamento e o que já está pedido (só a empresa da sessão). */
export async function situacaoDosFaltantes(empresaId: string, orcamentoId: string, db: Db = prisma): Promise<SituacaoFaltantes | null> {
  const o = await db.orcamento.findFirst({
    where: { id: orcamentoId, empresaId },
    select: {
      id: true, codigo: true, status: true, osGerada: { select: { id: true } },
      produtos: { select: { produtoId: true, quantidade: true, materialId: true } },
      servicos: { select: { materiais: { select: { produtoId: true, quantidade: true } } } },
    },
  });
  if (!o) return null;
  // Kit de produtos: o que falta comprar são os itens dele
  const necessidade = await abrirKits(empresaId, necessidadePorProduto({ produtos: o.produtos, materiais: o.servicos.flatMap((s) => s.materiais) }), db);
  const ids = [...necessidade.keys()];
  const [produtos, abertos, saiu] = await Promise.all([
    ids.length ? db.produto.findMany({ where: { id: { in: ids }, empresaId }, select: { id: true, nome: true, unidade: true, controlaEstoque: true, saldo: true } }) : Promise.resolve([]),
    pedidosAbertos({ empresaId, orcamentoId: o.id }, db),
    saidasDoOrcamento(empresaId, o.id, db),
  ]);
  const faltantes = faltantesDoOrcamento(
    necessidade,
    produtos.map((p) => ({ id: p.id, nome: p.nome, unidade: p.unidade, controlaEstoque: p.controlaEstoque, disponivel: arred(Number(p.saldo)) })),
    abertos,
    saiu,
  );
  return { orcamento: { id: o.id, codigo: o.codigo, status: o.status, osGeradaId: o.osGerada?.id ?? null }, faltantes, abertos };
}

export type ResultadoSolicitacao =
  | { ok: true; acao: "criado" | "acrescentado" | "nada"; pedido: { id: string; numero: string } | null; pedidos: { id: string; numero: string }[]; itens: number }
  | { ok: false; status: number; erro: string };

/** Cria (ou completa) o pedido de compra dos faltantes deste orçamento. Clicar de novo não duplica. */
export async function solicitarCompraDosFaltantes(empresaId: string, usuarioId: string, orcamentoId: string, comCusto = false): Promise<ResultadoSolicitacao> {
  const executar = () => prisma.$transaction(async (tx): Promise<ResultadoSolicitacao> => {
    // Trava por orçamento: dois cliques ao mesmo tempo esperam um pelo outro e o segundo vê o pedido do primeiro
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`compra-faltantes:${orcamentoId}`}))`;
    const s = await situacaoDosFaltantes(empresaId, orcamentoId, tx);
    if (!s) return { ok: false, status: 404, erro: "Orçamento não encontrado. Atualize a página." };
    if (!orcamentoAceitaSolicitacao(s.orcamento.status)) return { ok: false, status: 400, erro: "A compra dos faltantes só é solicitada depois que o cliente aprova o orçamento." };
    const plano = planoDaSolicitacao(s.faltantes, s.abertos);
    if (plano.acao === "nada") {
      if (!s.faltantes.length) return { ok: false, status: 400, erro: "Nenhum item deste orçamento está faltando no estoque." };
      return { ok: true, acao: "nada", pedido: plano.pedidos[0] ?? null, pedidos: plano.pedidos, itens: 0 };
    }
    const estimados = await estimadosDosFaltantes(tx, empresaId, plano.itens, comCusto);
    if (plano.acao === "acrescentar") {
      const pedido = await tx.pedidoCompraInterno.findUniqueOrThrow({ where: { id: plano.pedidoId }, select: { id: true, numero: true, itens: { select: { id: true, produtoId: true, quantidade: true } } } });
      await aplicarMedidas(tx, pedido.itens);
      for (const it of plano.itens) {
        const existente = pedido.itens.find((i) => i.produtoId === it.produtoId);
        if (existente) await mudarQuantidade(tx, empresaId, existente.id, Number(existente.quantidade) + it.quantidade);
        else await tx.pedidoCompraItem.create({ data: { pedidoId: pedido.id, produtoId: it.produtoId, descricao: it.descricao, quantidade: it.quantidade, unidade: it.unidade, valorEstimado: estimados.valor(it.produtoId) } });
      }
      await registrarEventoPedido({
        empresaId, pedidoId: pedido.id, tipo: "EDITADO", usuarioId,
        detalhe: `Faltantes do orçamento ${s.orcamento.codigo}: ${plano.itens.map((i) => `${i.descricao} +${i.quantidade} ${i.unidade}`).join("; ")}${estimados.origem}`.slice(0, 1000),
      }, tx);
      return { ok: true, acao: "acrescentado", pedido: { id: pedido.id, numero: pedido.numero }, pedidos: [{ id: pedido.id, numero: pedido.numero }], itens: plano.itens.length };
    }
    const numero = await proximoNumeroPedido(empresaId, tx);
    const pedido = await tx.pedidoCompraInterno.create({
      data: {
        empresaId, numero, orcamentoId: s.orcamento.id, ordemServicoId: s.orcamento.osGeradaId, solicitanteId: usuarioId,
        status: "SOLICITADO", observacao: observacaoDeOrigem(s.orcamento.codigo),
        itens: { create: plano.itens.map((i) => ({ produtoId: i.produtoId, descricao: i.descricao, quantidade: i.quantidade, unidade: i.unidade, valorEstimado: estimados.valor(i.produtoId) })) },
      },
      select: { id: true, numero: true },
    });
    await registrarEventoPedido({
      empresaId, pedidoId: pedido.id, tipo: "CRIADO", usuarioId,
      detalhe: `${plano.itens.length} ${plano.itens.length === 1 ? "item" : "itens"} · faltantes do orçamento ${s.orcamento.codigo}${estimados.origem}`.slice(0, 1000),
    }, tx);
    return { ok: true, acao: "criado", pedido, pedidos: [pedido], itens: plano.itens.length };
  });
  // Dois pedidos de orçamentos diferentes ao mesmo tempo podem disputar o número: tenta de novo (como o POST do pedido)
  for (let tentativa = 0; ; tentativa++) {
    try { return await executar(); }
    catch (e) { if (tentativa >= 2 || (e as { code?: string })?.code !== "P2002") throw e; }
  }
}
