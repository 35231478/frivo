/**
 * Frente F, item 3: COTAÇÃO DE COMPRA no servidor (as regras puras em lib/compras/cotacao).
 *
 * - pedirCotacoes: uma cotação por fornecedor (ativo, da empresa), com uma linha de preço vazia por item. O pedido
 *   "Solicitado" passa a "Em cotação". Fornecedor que já tem cotação no pedido não ganha outra.
 * - responder (link do fornecedor ou digitada): grava os preços e as condições; a cotação fica "Respondida". Dá para
 *   mudar a resposta até alguém escolher.
 * - escolher: a cotação fica "Escolhida", as outras "Descartadas"; o pedido fica com o fornecedor, o frete e os preços
 *   dela (o item sem preço nela fica como estava). O escolhido desistiu: dá para escolher outra que já respondeu.
 * - descartar: tira um fornecedor da comparação (a cotação fica no histórico). Pedir de novo a ele a traz de volta.
 * Tudo grava no histórico do pedido.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { aplicarMedidas, mudarValorDaCompra } from "@/lib/compras/item-medida-server";
import { comoComprou } from "@/lib/compras/item-medida";
import { pedidoEncerrado } from "@/lib/compras/pedido";
import { registrarEventoPedido } from "@/lib/compras/pedido-server";
import {
  MAX_FORNECEDORES_COTACAO, compararCotacoes, cotacaoAberta, erroDaResposta, podeEscolherCotacao, totalDaCotacao,
  type RespostaCotacao, type SituacaoCotacao,
} from "@/lib/compras/cotacao";
import { formatarMoeda } from "@/lib/utils";

export class ErroCotacao extends Error { constructor(readonly status: number, msg: string) { super(msg); } }

const SELECT_COTACAO = {
  id: true, situacao: true, tokenPublico: true, prazoEntregaDias: true, validadeEm: true, frete: true, condicaoPagamento: true,
  observacao: true, enviadaEm: true, respondidaEm: true, respondidaPorId: true, escolhidaEm: true, criadoEm: true,
  fornecedor: { select: { id: true, nome: true, email: true, telefone: true } },
  precos: { select: { pedidoItemId: true, valorUnitario: true, disponivel: true, observacao: true } },
} satisfies Prisma.CotacaoCompraSelect;

type CotacaoDb = Prisma.CotacaoCompraGetPayload<{ select: typeof SELECT_COTACAO }>;

export interface CotacaoTela {
  id: string; situacao: SituacaoCotacao; token: string;
  fornecedor: { id: string; nome: string; email: string | null; telefone: string | null };
  prazoEntregaDias: number | null; validadeEm: string | null; frete: number | null; condicaoPagamento: string | null; observacao: string | null;
  respondidaEm: string | null; digitada: boolean; escolhidaEm: string | null;
  precos: { pedidoItemId: string; valorUnitario: number | null; disponivel: boolean; observacao: string | null }[];
  total: number; cobertos: number; completa: boolean;
}

function paraTela(c: CotacaoDb, itens: { id: string; descricao: string; quantidade: number; unidade: string }[]): CotacaoTela {
  const precos = c.precos.map((p) => ({ pedidoItemId: p.pedidoItemId, valorUnitario: p.valorUnitario == null ? null : Number(p.valorUnitario), disponivel: p.disponivel, observacao: p.observacao }));
  const frete = c.frete == null ? null : Number(c.frete);
  return {
    id: c.id, situacao: c.situacao as SituacaoCotacao, token: c.tokenPublico, fornecedor: c.fornecedor,
    prazoEntregaDias: c.prazoEntregaDias, validadeEm: c.validadeEm ? c.validadeEm.toISOString().slice(0, 10) : null, frete,
    condicaoPagamento: c.condicaoPagamento, observacao: c.observacao,
    respondidaEm: c.respondidaEm?.toISOString() ?? null, digitada: !!c.respondidaPorId, escolhidaEm: c.escolhidaEm?.toISOString() ?? null,
    precos, ...totalDaCotacao(itens, { frete, precos }),
  };
}

const itensDoPedido = async (pedidoId: string, db: Prisma.TransactionClient | typeof prisma = prisma) =>
  (await aplicarMedidas(db, await db.pedidoCompraItem.findMany({ where: { pedidoId }, orderBy: { id: "asc" }, select: { id: true, descricao: true, quantidade: true, unidade: true } })))
    // O fornecedor cota por unidade da compra (o rolo)
    .map((i) => ({ id: i.id, descricao: i.descricao, ...comoComprou({ quantidade: Number(i.quantidade), unidade: i.unidade, medida: i.medida }) }));

/** As cotações do pedido para a tela (com a comparação) */
export async function cotacoesDoPedido(empresaId: string, pedidoId: string) {
  const [itens, cotacoes] = await Promise.all([
    itensDoPedido(pedidoId),
    prisma.cotacaoCompra.findMany({ where: { empresaId, pedidoId }, orderBy: { criadoEm: "asc" }, select: SELECT_COTACAO }),
  ]);
  const telas = cotacoes.map((c) => paraTela(c, itens));
  const cmp = compararCotacoes(itens, telas);
  return { itens, cotacoes: telas, menorPorItem: Object.fromEntries(cmp.menorPorItem), melhor: cmp.melhor };
}

/** O pedido trancado até o fim da transação: duas escolhas (ou uma resposta e uma escolha) ao mesmo tempo entram em fila */
const travarPedido = (tx: Prisma.TransactionClient, pedidoId: string) => tx.$queryRaw`SELECT id FROM pedidos_compra_interno WHERE id = ${pedidoId} FOR UPDATE`;

async function pedidoDaEmpresa(empresaId: string, pedidoId: string, db: Prisma.TransactionClient | typeof prisma = prisma) {
  const p = await db.pedidoCompraInterno.findFirst({ where: { id: pedidoId, empresaId }, select: { id: true, numero: true, status: true, empresaId: true } });
  if (!p) throw new ErroCotacao(404, "Pedido não encontrado. Atualize a página.");
  return p;
}

/** Pede cotação aos fornecedores (ignora quem já tem cotação neste pedido; o descartado volta para a comparação) */
export async function pedirCotacoes(empresaId: string, usuarioId: string, pedidoId: string, fornecedorIds: readonly string[]) {
  const ids = [...new Set(fornecedorIds)];
  if (!ids.length) throw new ErroCotacao(400, "Escolha pelo menos um fornecedor.");
  return prisma.$transaction(async (tx) => {
    await travarPedido(tx, pedidoId);
    const pedido = await pedidoDaEmpresa(empresaId, pedidoId, tx);
    if (pedidoEncerrado(pedido.status)) throw new ErroCotacao(409, "Pedido encerrado: não aceita mais cotação. Crie outro pedido.");
    const itens = await itensDoPedido(pedidoId, tx);
    if (!itens.length) throw new ErroCotacao(400, "O pedido não tem itens para cotar.");
    const fornecedores = await tx.fornecedor.findMany({ where: { id: { in: ids }, empresaId, ativo: true }, select: { id: true, nome: true } });
    if (fornecedores.length !== ids.length) throw new ErroCotacao(400, "Fornecedor inválido ou inativo. Escolha outro.");
    const cotacoes = await tx.cotacaoCompra.findMany({ where: { pedidoId }, select: { id: true, fornecedorId: true, situacao: true, respondidaEm: true } });
    const ja = new Set(cotacoes.map((c) => c.fornecedorId));
    const novos = fornecedores.filter((f) => !ja.has(f.id));
    const voltam = cotacoes.filter((c) => c.situacao === "DESCARTADA" && ids.includes(c.fornecedorId));
    if (ja.size + novos.length > MAX_FORNECEDORES_COTACAO) throw new ErroCotacao(400, `No máximo ${MAX_FORNECEDORES_COTACAO} fornecedores por pedido.`);
    for (const f of novos) {
      await tx.cotacaoCompra.create({
        data: {
          empresaId, pedidoId, fornecedorId: f.id, criadoPorId: usuarioId,
          precos: { create: itens.map((i) => ({ empresaId, pedidoItemId: i.id })) },
        },
      });
    }
    for (const c of voltam) await tx.cotacaoCompra.update({ where: { id: c.id }, data: { situacao: c.respondidaEm ? "RESPONDIDA" : "AGUARDANDO" } });
    const pedidas = fornecedores.filter((f) => !ja.has(f.id) || voltam.some((c) => c.fornecedorId === f.id));
    if (pedidas.length) {
      await registrarEventoPedido({ empresaId, pedidoId, tipo: "COTACAO_PEDIDA", usuarioId, detalhe: pedidas.map((f) => f.nome).join(", ") }, tx);
      if (pedido.status === "SOLICITADO") {
        await tx.pedidoCompraInterno.update({ where: { id: pedidoId }, data: { status: "COTANDO", statusEm: new Date() } });
        await registrarEventoPedido({ empresaId, pedidoId, tipo: "STATUS", usuarioId, detalhe: "Solicitado → Em cotação" }, tx);
      }
    }
    return { criadas: pedidas.length, jaTinham: fornecedores.length - pedidas.length };
  });
}

/** Grava a resposta (o fornecedor pelo link, sem usuário; ou o comprador digitando, com usuário) */
async function gravarResposta(tx: Prisma.TransactionClient, cotacao: { id: string; empresaId: string; pedidoId: string; situacao: string; fornecedorNome: string; pedidoStatus: string }, r: RespostaCotacao, usuarioId: string | null) {
  if (!cotacaoAberta(cotacao.situacao, pedidoEncerrado(cotacao.pedidoStatus)))
    throw new ErroCotacao(409, cotacao.situacao === "ESCOLHIDA" ? "Esta cotação já foi escolhida. Atualize a página." : "Esta cotação não recebe mais resposta.");
  const erro = erroDaResposta(r);
  if (erro) throw new ErroCotacao(400, erro);
  const linhas = await tx.cotacaoCompraPreco.findMany({ where: { cotacaoId: cotacao.id }, select: { id: true, pedidoItemId: true } });
  const porItem = new Map(linhas.map((l) => [l.pedidoItemId, l.id]));
  // O item incluído no pedido depois de pedir a cotação ainda não tem linha de preço nela
  const doPedido = new Set((await itensDoPedido(cotacao.pedidoId, tx)).map((i) => i.id));
  for (const p of r.precos) {
    if (!doPedido.has(p.pedidoItemId)) throw new ErroCotacao(400, "O pedido mudou e um item não está mais nele. Abra a cotação de novo.");
    const id = porItem.get(p.pedidoItemId);
    const data = { valorUnitario: p.disponivel ? p.valorUnitario : null, disponivel: p.disponivel, observacao: p.observacao?.trim() || null };
    if (id) await tx.cotacaoCompraPreco.update({ where: { id }, data });
    else await tx.cotacaoCompraPreco.create({ data: { empresaId: cotacao.empresaId, cotacaoId: cotacao.id, pedidoItemId: p.pedidoItemId, ...data } });
  }
  const primeira = cotacao.situacao === "AGUARDANDO";
  await tx.cotacaoCompra.update({
    where: { id: cotacao.id },
    data: {
      situacao: "RESPONDIDA", respondidaEm: new Date(), respondidaPorId: usuarioId,
      prazoEntregaDias: r.prazoEntregaDias, validadeEm: r.validadeEm ? new Date(`${r.validadeEm}T00:00:00Z`) : null, frete: r.frete,
      condicaoPagamento: r.condicaoPagamento?.trim() || null, observacao: r.observacao?.trim() || null,
    },
  });
  const quem = usuarioId ? "digitada pelo comprador" : r.respondente?.trim() ? `por ${r.respondente.trim()}` : "pelo link";
  await registrarEventoPedido({
    empresaId: cotacao.empresaId, pedidoId: cotacao.pedidoId, tipo: primeira ? "COTACAO_RESPONDIDA" : "COTACAO_ATUALIZADA", usuarioId,
    detalhe: `${cotacao.fornecedorNome} (${quem})`,
  }, tx);
}

const SELECT_PARA_RESPONDER = {
  id: true, empresaId: true, pedidoId: true, situacao: true,
  fornecedor: { select: { nome: true } }, pedido: { select: { status: true } },
} satisfies Prisma.CotacaoCompraSelect;
const resumo = (c: Prisma.CotacaoCompraGetPayload<{ select: typeof SELECT_PARA_RESPONDER }>) =>
  ({ id: c.id, empresaId: c.empresaId, pedidoId: c.pedidoId, situacao: c.situacao, fornecedorNome: c.fornecedor.nome, pedidoStatus: c.pedido.status });

/** A resposta pelo link público (sem login) */
export async function responderPeloLink(token: string, r: RespostaCotacao) {
  return prisma.$transaction(async (tx) => {
    const alvo = await tx.cotacaoCompra.findUnique({ where: { tokenPublico: token }, select: { pedidoId: true } });
    if (!alvo) throw new ErroCotacao(404, "Cotação não encontrada. Atualize a página.");
    await travarPedido(tx, alvo.pedidoId);
    const c = await tx.cotacaoCompra.findUniqueOrThrow({ where: { tokenPublico: token }, select: SELECT_PARA_RESPONDER });
    await gravarResposta(tx, resumo(c), r, null);
    return { ok: true };
  });
}

/** O comprador digita a resposta que recebeu por telefone ou e-mail */
export async function digitarResposta(empresaId: string, usuarioId: string, pedidoId: string, cotacaoId: string, r: RespostaCotacao) {
  return prisma.$transaction(async (tx) => {
    await travarPedido(tx, pedidoId);
    const c = await tx.cotacaoCompra.findFirst({ where: { id: cotacaoId, pedidoId, empresaId }, select: SELECT_PARA_RESPONDER });
    if (!c) throw new ErroCotacao(404, "Cotação não encontrada. Atualize a página.");
    await gravarResposta(tx, resumo(c), r, usuarioId);
    return { ok: true };
  });
}

/** Escolhe a cotação (respondida, mesmo que descartada antes): o pedido fica com o fornecedor, o frete e os preços dela */
export async function escolherCotacao(empresaId: string, usuarioId: string, pedidoId: string, cotacaoId: string) {
  return prisma.$transaction(async (tx) => {
    await travarPedido(tx, pedidoId);
    const c = await tx.cotacaoCompra.findFirst({
      where: { id: cotacaoId, pedidoId, empresaId },
      select: { id: true, situacao: true, respondidaEm: true, frete: true, fornecedorId: true, fornecedor: { select: { nome: true, ativo: true } }, pedido: { select: { status: true, frete: true } }, precos: { select: { pedidoItemId: true, valorUnitario: true, disponivel: true } } },
    });
    if (!c) throw new ErroCotacao(404, "Cotação não encontrada. Atualize a página.");
    if (pedidoEncerrado(c.pedido.status)) throw new ErroCotacao(409, "Pedido encerrado: a cotação não pode mais ser escolhida. Crie outro pedido.");
    if (!podeEscolherCotacao(c)) throw new ErroCotacao(409, c.situacao === "ESCOLHIDA" ? "Esta cotação já é a escolhida." : "Só uma cotação respondida pode ser escolhida.");
    if (!c.fornecedor.ativo) throw new ErroCotacao(409, "Este fornecedor está inativo.");
    const agora = new Date();
    const anterior = await tx.cotacaoCompra.findFirst({ where: { pedidoId, situacao: "ESCOLHIDA" }, select: { frete: true } });
    await tx.cotacaoCompra.updateMany({ where: { pedidoId, id: { not: c.id }, situacao: { in: ["AGUARDANDO", "RESPONDIDA", "ESCOLHIDA"] } }, data: { situacao: "DESCARTADA" } });
    await tx.cotacaoCompra.update({ where: { id: c.id }, data: { situacao: "ESCOLHIDA", escolhidaEm: agora, escolhidaPorId: usuarioId } });
    let semPreco = 0;
    for (const p of c.precos) {
      if (p.disponivel && p.valorUnitario != null) await mudarValorDaCompra(tx, empresaId, p.pedidoItemId, Number(p.valorUnitario));
      else semPreco++;
    }
    // O frete cotado vai junto (o total comparado tinha ele). Sem frete nesta: sai o que veio da escolhida antes; o que a
    // pessoa pôs no pedido fica
    const freteDaAnterior = anterior?.frete != null && Number(anterior.frete) === Number(c.pedido.frete);
    const frete = c.frete ?? (freteDaAnterior ? 0 : null);
    await tx.pedidoCompraInterno.update({ where: { id: pedidoId }, data: { fornecedorId: c.fornecedorId, ...(frete != null && { frete }) } });
    // Escolheu o fornecedor: a Cotação de compra vira Pedido de compra e sai de "Em cotação" (com parte recebida, segue Parcial)
    await tx.pedidoCompraInterno.updateMany({ where: { id: pedidoId, movimento: "COTACAO" }, data: { movimento: "PEDIDO" } });
    await tx.pedidoCompraInterno.updateMany({ where: { id: pedidoId, status: "COTANDO" }, data: { status: "SOLICITADO", statusEm: agora } });
    const itens = await itensDoPedido(pedidoId, tx);
    const { total } = totalDaCotacao(itens, { frete: c.frete == null ? null : Number(c.frete), precos: c.precos.map((p) => ({ pedidoItemId: p.pedidoItemId, valorUnitario: p.valorUnitario == null ? null : Number(p.valorUnitario), disponivel: p.disponivel })) });
    await registrarEventoPedido({
      empresaId, pedidoId, tipo: "COTACAO_ESCOLHIDA", usuarioId,
      detalhe: `${c.fornecedor.nome} · ${formatarMoeda(total)}${semPreco ? ` · ${semPreco} ${semPreco === 1 ? "item sem preço nesta cotação" : "itens sem preço nesta cotação"}` : ""}`,
    }, tx);
    return { ok: true, total };
  });
}

/** Tira um fornecedor da comparação (a cotação fica no histórico como descartada) */
export async function descartarCotacao(empresaId: string, usuarioId: string, pedidoId: string, cotacaoId: string) {
  return prisma.$transaction(async (tx) => {
    const c = await tx.cotacaoCompra.findFirst({ where: { id: cotacaoId, pedidoId, empresaId }, select: { id: true, situacao: true, fornecedor: { select: { nome: true } }, pedido: { select: { status: true } } } });
    if (!c) throw new ErroCotacao(404, "Cotação não encontrada. Atualize a página.");
    if (pedidoEncerrado(c.pedido.status)) throw new ErroCotacao(409, "Pedido encerrado.");
    if (c.situacao === "DESCARTADA") return { ok: true };
    if (c.situacao === "ESCOLHIDA") throw new ErroCotacao(409, "A cotação escolhida não pode ser descartada: escolha outra antes.");
    await tx.cotacaoCompra.update({ where: { id: c.id }, data: { situacao: "DESCARTADA" } });
    await registrarEventoPedido({ empresaId, pedidoId, tipo: "COTACAO_DESCARTADA", usuarioId, detalhe: c.fornecedor.nome }, tx);
    return { ok: true };
  });
}

/** Marca que o link foi enviado ao fornecedor (WhatsApp ou link copiado). Cada envio regrava: o link vale 180 dias desde o último */
export async function marcarEnviada(empresaId: string, pedidoId: string, cotacaoId: string) {
  await prisma.cotacaoCompra.updateMany({ where: { id: cotacaoId, pedidoId, empresaId }, data: { enviadaEm: new Date() } });
}

/** O que o fornecedor vê pelo link: a empresa, o pedido, os itens e a resposta dele (nada de preço de outro fornecedor) */
export async function cotacaoPublica(token: string) {
  const c = await prisma.cotacaoCompra.findUnique({
    where: { tokenPublico: token },
    select: {
      ...SELECT_COTACAO,
      pedido: { select: { id: true, numero: true, status: true, prazoNecessario: true, observacao: true, empresa: { select: { nome: true, nomeFantasia: true, logo: true, telefone: true, email: true } } } },
    },
  });
  if (!c) return null;
  const itens = await itensDoPedido(c.pedido.id);
  const { pedido, ...resto } = c;
  return {
    pedido: { numero: pedido.numero, prazoNecessario: pedido.prazoNecessario?.toISOString() ?? null, observacao: pedido.observacao, encerrado: pedidoEncerrado(pedido.status), cancelado: pedido.status === "CANCELADO" },
    empresa: pedido.empresa,
    itens,
    cotacao: paraTela(resto, itens),
  };
}
