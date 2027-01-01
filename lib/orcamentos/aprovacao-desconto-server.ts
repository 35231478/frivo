/**
 * Limite de desconto do orçamento — servidor. A regra pura está em aprovacao-desconto.ts. Toda gravação que muda item,
 * preço ou desconto chama `reavaliarDesconto` na MESMA transação, depois de gravar: a conta sai do que ficou no banco, e
 * não do que veio da tela.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { pode, type Permissoes } from "@/lib/permissoes";
import { precosDosItens } from "@/lib/precos/tabela-vigente-server";
import { registrarEvento } from "@/lib/orcamentos/ciclo-server";
import { agendarPush, notificarDescontoDecidido, notificarDescontoPedido } from "@/lib/push/eventos";
import { formatarMoeda } from "@/lib/utils";
import {
  contaDoDesconto, decisaoAoSalvar, motivoNaoDecide, pctBR, situacaoDoDesconto,
  type ContaDoDesconto, type LinhaDoDesconto, type SituacaoDesconto,
} from "@/lib/orcamentos/aprovacao-desconto";
import { valeOValorMensal } from "@/lib/orcamentos/valor-da-negociacao";

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;

const n = (v: unknown) => Number(v ?? 0) || 0;
const ehAdmin = (role: string | null | undefined) => role === "ADMIN" || role === "SUPER_ADMIN";

/** O limite de quem salva (null = sem limite). Sempre do banco: mudar o perfil vale na hora, sem novo login */
export async function limiteDeDesconto(usuarioId: string | null | undefined, role?: string | null, db: Db = prisma): Promise<number | null> {
  if (!usuarioId || ehAdmin(role)) return null;
  const u = await db.usuario.findUnique({ where: { id: usuarioId }, select: { role: true, perfilAcesso: { select: { limiteDesconto: true } } } });
  if (!u || ehAdmin(u.role) || u.perfilAcesso?.limiteDesconto == null) return null;
  return Number(u.perfilAcesso.limiteDesconto);
}

/** Para a tela de edição: o limite de quem edita ou, se maior, o desconto já aprovado neste orçamento */
export async function limiteAoEditar(orcamentoId: string, quem: QuemSalva): Promise<number | null> {
  const [limite, o] = await Promise.all([
    limiteDeDesconto(quem.id, quem.role),
    // sem-empresa: a tela de edição já leu este orçamento pela empresa
    prisma.orcamento.findUnique({ where: { id: orcamentoId }, select: { descontoAprovacao: true, descontoAprovadoPct: true } }),
  ]);
  return limite == null ? null : Math.max(limite, o?.descontoAprovacao === "APROVADO" ? Number(o.descontoAprovadoPct ?? 0) : 0);
}

const SELECT_DINHEIRO = {
  clienteId: true, desconto: true, cobrancaMateriais: true, tipo: true, totalGeral: true, valorMensal: true,
  servicos: { select: {
    servicoId: true, quantidade: true, valorUnitario: true, valorTotal: true, valorBase: true, valorManual: true, ajusteMateriais: true,
    materiais: { select: { produtoId: true, quantidade: true, quantidadePadrao: true, valorVendaUnit: true, comportamento: true } },
  } },
  produtos: { select: { produtoId: true, quantidade: true, valorUnitario: true, valorTotal: true } },
} satisfies Prisma.OrcamentoSelect;
type Dinheiro = Prisma.OrcamentoGetPayload<{ select: typeof SELECT_DINHEIRO }>;

/** O valor combinado da proposta recorrente; 0 = vale o total dos itens */
const combinadoDe = (o: Dinheiro) => (valeOValorMensal(o) ? n(o.valorMensal) : 0);

/** O que faz o desconto mudar: cliente (a tabela de preço), itens, quantidades, preços, desconto e valor combinado. A ordem não conta */
function chave(o: Dinheiro): string {
  const mat = (m: Dinheiro["servicos"][number]["materiais"][number]) => [m.produtoId, n(m.quantidade), n(m.quantidadePadrao), n(m.valorVendaUnit), m.comportamento].join(":");
  return JSON.stringify([
    o.clienteId, n(o.desconto), combinadoDe(o),
    o.servicos.map((s) => [s.servicoId, n(s.quantidade), n(s.valorUnitario), n(s.valorTotal), n(s.valorBase), s.materiais.map(mat).sort().join("|")].join(";")).sort(),
    o.produtos.map((p) => [p.produtoId, n(p.quantidade), n(p.valorUnitario), n(p.valorTotal)].join(";")).sort(),
  ]);
}

/** O retrato do dinheiro antes de gravar (para saber depois se itens ou desconto mudaram) */
export async function retratoDoDesconto(db: Db, orcamentoId: string): Promise<string> {
  // sem-empresa: quem grava já leu este orçamento pela empresa
  return chave(await db.orcamento.findUniqueOrThrow({ where: { id: orcamentoId }, select: SELECT_DINHEIRO }));
}

/** O preço de tabela de cada item: o da tabela do cliente, se vale; senão o do cadastro */
async function precosDeTabela(db: Db, empresaId: string, o: Dinheiro): Promise<(tipo: "S" | "P", id: string | null) => number | null> {
  const servicoIds = [...new Set(o.servicos.flatMap((s) => s.servicoId ?? []))];
  const produtoIds = [...new Set([...o.produtos.flatMap((p) => p.produtoId ?? []), ...o.servicos.flatMap((s) => s.materiais.flatMap((m) => m.produtoId ?? []))])];
  if (!servicoIds.length && !produtoIds.length) return () => null;
  const [daTabela, servicos, produtos] = await Promise.all([
    precosDosItens(empresaId, { clienteId: o.clienteId }, [...servicoIds.map((id) => ({ tipo: "SERVICO" as const, id })), ...produtoIds.map((id) => ({ tipo: "PRODUTO" as const, id }))], db),
    servicoIds.length ? db.servico.findMany({ where: { empresaId, id: { in: servicoIds } }, select: { id: true, valorPadrao: true } }) : [],
    produtoIds.length ? db.produto.findMany({ where: { empresaId, id: { in: produtoIds } }, select: { id: true, valorPadrao: true } }) : [],
  ]);
  const cadastro = { S: new Map(servicos.map((x) => [x.id, n(x.valorPadrao)])), P: new Map(produtos.map((x) => [x.id, n(x.valorPadrao)])) };
  return (tipo, id) => (id ? daTabela.get(id)?.valorFinal ?? (cadastro[tipo].get(id) || null) : null);
}

async function contaNoBanco(db: Db, empresaId: string, o: Dinheiro): Promise<ContaDoDesconto> {
  const preco = await precosDeTabela(db, empresaId, o);
  const linhas: LinhaDoDesconto[] = [
    ...o.servicos.map((s) => ({
      ...s, tabela: preco("S", s.servicoId),
      materiais: s.materiais.map((m) => ({ quantidade: n(m.quantidade), quantidadePadrao: n(m.quantidadePadrao), valorVendaUnit: n(m.valorVendaUnit), comportamento: m.comportamento, tabela: preco("P", m.produtoId) })),
    })),
    ...o.produtos.map((p) => ({ ...p, tabela: preco("P", p.produtoId) })),
  ];
  return contaDoDesconto(linhas, o.desconto, o.cobrancaMateriais, combinadoDe(o));
}

/** A venda aprovada não pode ficar aguardando: acima do limite, a edição é recusada */
export class ErroLimiteDesconto extends Error {}

const detalheDaConta = (c: ContaDoDesconto) => [
  `${pctBR(c.percentual)} (${formatarMoeda(c.total)} de ${formatarMoeda(c.bruto)})`,
  c.abaixoTabela > 0 ? `${formatarMoeda(c.abaixoTabela)} abaixo da tabela` : null,
  c.combinado > 0 ? `${formatarMoeda(c.combinado)} do valor combinado` : null,
].filter(Boolean).join(", ");

export interface QuemSalva { id: string | null | undefined; role?: string | null }

/**
 * Confere o desconto do que acabou de ser gravado e muda a situação dele, com o evento no histórico e o aviso no sino de
 * quem aprova. `antes`: o retrato de antes da gravação (null = orçamento novo). Devolve a situação e o "atualizado em" novo
 * (null = o orçamento não foi tocado aqui).
 */
export async function reavaliarDesconto(tx: Tx, p: { empresaId: string; orcamentoId: string; quem: QuemSalva; antes: string | null; vendaAprovada?: boolean }): Promise<{ situacao: SituacaoDesconto | null; atualizadoEm: Date | null }> {
  const o = await tx.orcamento.findUniqueOrThrow({ where: { id: p.orcamentoId, empresaId: p.empresaId }, select: { ...SELECT_DINHEIRO, descontoAprovacao: true, descontoAprovadoPct: true } });
  const situacao = situacaoDoDesconto(o.descontoAprovacao);
  const mudou = p.antes === null || p.antes !== chave(o);
  if (!mudou) return { situacao, atualizadoEm: null };
  const [limite, conta] = await Promise.all([limiteDeDesconto(p.quem.id, p.quem.role, tx), contaNoBanco(tx, p.empresaId, o)]);
  const decisao = decisaoAoSalvar({ mudou, situacao, aprovadoPct: o.descontoAprovadoPct == null ? null : Number(o.descontoAprovadoPct), conta, limite });
  if (decisao === "MANTEM" || (decisao === "LIVRE" && !situacao)) return { situacao, atualizadoEm: null };

  const zerado = { descontoAprovadoPct: null, descontoDecididoPorId: null, descontoDecididoEm: null, descontoMotivo: null };
  if (decisao === "LIVRE") {
    const r = await tx.orcamento.update({ where: { id: p.orcamentoId, empresaId: p.empresaId }, data: { descontoAprovacao: null, descontoPedidoPct: null, descontoPedidoPorId: null, descontoPedidoEm: null, ...zerado }, select: { atualizadoEm: true } });
    if (situacao !== "APROVADO") await registrarEvento({ empresaId: p.empresaId, orcamentoId: p.orcamentoId, tipo: "DESCONTO_LIBERADO", usuarioId: p.quem.id, detalhe: detalheDaConta(conta) }, tx);
    return { situacao: null, atualizadoEm: r.atualizadoEm };
  }
  if (p.vendaAprovada) throw new ErroLimiteDesconto(`O desconto de ${pctBR(conta.percentual)} passa do limite de ${pctBR(limite)} do perfil. A venda aprovada não vai para aprovação: reduza o desconto.`);
  const r = await tx.orcamento.update({
    where: { id: p.orcamentoId, empresaId: p.empresaId }, select: { atualizadoEm: true },
    data: { descontoAprovacao: "AGUARDANDO", descontoPedidoPct: conta.percentual, descontoPedidoPorId: p.quem.id ?? null, descontoPedidoEm: new Date(), ...zerado },
  });
  const evento = await registrarEvento({
    empresaId: p.empresaId, orcamentoId: p.orcamentoId, tipo: "DESCONTO_PEDIDO", usuarioId: p.quem.id,
    detalhe: `${detalheDaConta(conta)}. Limite do perfil: ${pctBR(limite)}`,
  }, tx);
  // Sai depois da resposta e confere o evento no banco: a transação desfeita não avisa ninguém
  agendarPush(() => notificarDescontoPedido(p.empresaId, p.orcamentoId, evento.id));
  return { situacao: "AGUARDANDO", atualizadoEm: r.atualizadoEm };
}

/* ───────── aprovar e recusar ───────── */

export interface QuemDecide { id: string; role?: string | null; permissoes?: unknown }

/** Administrador: o papel de administrador ou o perfil do tipo Administrador */
async function ehAdministrador(quem: QuemDecide, db: Db): Promise<boolean> {
  if (ehAdmin(quem.role)) return true;
  // sem-empresa: a própria pessoa da sessão
  const u = await db.usuario.findUnique({ where: { id: quem.id }, select: { role: true, perfilAcesso: { select: { tipo: true, ativo: true } } } });
  return ehAdmin(u?.role) || (u?.perfilAcesso?.tipo === "ADMINISTRADOR" && u.perfilAcesso.ativo);
}
export const podeAprovarDesconto = (quem: { role?: string | null; permissoes?: unknown }) =>
  pode(quem.permissoes as Permissoes, "orcamentos", "aprovarDesconto", quem.role ?? undefined);

/** Quem está olhando, para a tela mostrar (ou explicar) o Aprovar e o Recusar com a mesma regra da rota */
export async function quemDecideDesconto(quem: QuemDecide) {
  const podeAprovar = podeAprovarDesconto(quem);
  return { id: quem.id, podeAprovar, administrador: podeAprovar && await ehAdministrador(quem, prisma) };
}

export const SEM_DESCONTOS_A_APROVAR = { descontosAAprovar: 0, descontoAAprovarId: null as string | null };

/**
 * Os orçamentos com desconto esperando a decisão desta pessoa (o sino e Pendências), com o pedido mais recente. A mesma
 * regra de `motivoNaoDecide`: quem pediu não conta o próprio pedido, salvo o administrador; o cancelado fica fora.
 */
export async function contarDescontosAAprovar(empresaId: string, quem: QuemDecide, escopo: Prisma.OrcamentoWhereInput = {}) {
  const pessoa = await quemDecideDesconto(quem);
  if (!pessoa.podeAprovar) return SEM_DESCONTOS_A_APROVAR;
  const where: Prisma.OrcamentoWhereInput = { AND: [
    { empresaId, status: { not: "CANCELADO" }, descontoAprovacao: "AGUARDANDO" },
    // O pedido sem autor guardado também espera: no SQL, NULL não passa no "diferente de"
    pessoa.administrador ? {} : { OR: [{ descontoPedidoPorId: null }, { descontoPedidoPorId: { not: quem.id } }] },
    escopo,
  ] };
  const [descontosAAprovar, ultimo] = await Promise.all([
    prisma.orcamento.count({ where }),
    prisma.orcamento.findFirst({ where, orderBy: [{ descontoPedidoEm: "desc" }, { id: "asc" }], select: { id: true } }),
  ]);
  return { descontosAAprovar, descontoAAprovarId: ultimo?.id ?? null };
}

export type ResultadoDecisao = { ok: true; situacao: SituacaoDesconto } | { ok: false; status: number; erro: string };

export async function decidirDesconto(empresaId: string, orcamentoId: string, d: { acao: "aprovar" } | { acao: "recusar"; motivo: string }, quem: QuemDecide): Promise<ResultadoDecisao> {
  const pessoa = await quemDecideDesconto(quem);
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM orcamentos WHERE id = ${orcamentoId} AND empresa_id = ${empresaId} FOR UPDATE`;
    const o = await tx.orcamento.findFirst({ where: { id: orcamentoId, empresaId }, select: { ...SELECT_DINHEIRO, status: true, descontoAprovacao: true, descontoPedidoPorId: true } });
    if (!o) return { ok: false, status: 404, erro: "Orçamento não encontrado. Atualize a página." } as const;
    const motivo = motivoNaoDecide({ situacao: situacaoDoDesconto(o.descontoAprovacao), pedidoPorId: o.descontoPedidoPorId }, pessoa);
    if (motivo) return { ok: false, status: o.descontoAprovacao === "AGUARDANDO" || !pessoa.podeAprovar ? 403 : 409, erro: motivo } as const;
    if (o.status === "CANCELADO") return { ok: false, status: 409, erro: "O orçamento está cancelado. Reabra antes de decidir o desconto." } as const;
    // Aprova o que está no orçamento agora, a preço de tabela de hoje
    const conta = await contaNoBanco(tx, empresaId, o);
    const situacao = d.acao === "aprovar" ? "APROVADO" as const : "RECUSADO" as const;
    await tx.orcamento.update({ where: { id: orcamentoId }, data: {
      descontoAprovacao: situacao, descontoPedidoPct: conta.percentual, descontoAprovadoPct: d.acao === "aprovar" ? conta.percentual : null,
      descontoDecididoPorId: quem.id, descontoDecididoEm: new Date(), descontoMotivo: d.acao === "recusar" ? d.motivo : null,
    } });
    const evento = await registrarEvento({
      empresaId, orcamentoId, usuarioId: quem.id, tipo: d.acao === "aprovar" ? "DESCONTO_APROVADO" : "DESCONTO_RECUSADO",
      detalhe: d.acao === "aprovar" ? detalheDaConta(conta) : `${pctBR(conta.percentual)}. Motivo: ${d.motivo}`,
    }, tx);
    if (o.descontoPedidoPorId && o.descontoPedidoPorId !== quem.id) agendarPush(() => notificarDescontoDecidido(empresaId, orcamentoId, evento.id));
    return { ok: true, situacao } as const;
  });
}
