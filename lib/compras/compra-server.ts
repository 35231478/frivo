/**
 * NOVA COMPRA no servidor (regras puras em lib/compras/movimento): o que a tela da compra grava além do pedido e a
 * entrada da Compra já recebida. A previsão no fluxo de caixa fica em lib/compras/previsao-server. Empresa sempre a da sessão (quem chama passa).
 */
import type { FormaPagamento, Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { aplicarMedidas, medidaNoCreate, type ComMedida } from "@/lib/compras/item-medida-server";
import { chaveDiaBR, diaCivilDeChave } from "@/lib/fuso";
import { categoriaParaGravar, respostaRefEmpresa, validarRefEmpresa } from "@/lib/ref-empresa";
import { formatarMoeda, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import {
  LABEL_MOVIMENTO, LABEL_TIPO_COMPRA, faltaNaCompra, totaisDaCompra,
  type CustosCompra, type MovimentoTela, type TipoCompra,
} from "@/lib/compras/movimento";
import { recebidoDoItem } from "@/lib/compras/recebimento-calc";
import type { CorpoRecebimento } from "@/lib/compras/recebimento";
import type { ParcelaPlano } from "@/lib/financeiro/parcelas";
import { diaBaseDaRegra, textoFrequencia, type Frequencia } from "@/lib/compras/recorrencia";
import { podeVincularNf, type CompraDoPedidoTela, type ItemPedidoTela, type UsuarioPedido } from "@/lib/compras/pedido";
import { ErroRecebimento, receberNaTransacao } from "@/lib/compras/recebimento-server";
import { ErroEstoque } from "@/lib/estoque/servidor";
import { ErroMesFechado } from "@/lib/financeiro/mes-fechado-server";
import { errosNosCampos } from "@/lib/forms/erros-server";
import { JANELA_DINHEIRO_MS, REPETIDA, msgRepetida } from "@/lib/ao-mesmo-tempo/repetida";

type Tx = Prisma.TransactionClient;

/** O corpo da tela da compra, já validado pelo zod (lib/validations › pedidoCompraSchema e pedidoCompraEdicaoSchema) */
export interface DadosCompra {
  tipoCompra?: TipoCompra; movimento?: MovimentoTela; motivoCancelamento?: string | null; dataCompra?: string | null; codigoReferencia?: string | null;
  categoriaId?: string | null; centroCustoId?: string | null; contaBancariaId?: string | null; formaPagamento?: string | null;
  frete?: number; seguro?: number; impostos?: number; outrasDespesas?: number; desconto?: number;
  parcelas?: ParcelaPlano[] | null; gerarFinanceiro?: boolean; dataRecebimento?: string | null; horaRecebimento?: string | null;
  repetir?: { frequencia: Frequencia; intervalo: number; proximaEm: string; fimEm?: string | null } | null;
  fornecedorId?: string | null; prazoNecessario?: string | null; compradorId?: string | null; observacao?: string | null; motivo?: string | null;
  itens: { produtoId?: string | null; descricao: string; quantidade: number; unidade: string; valorEstimado?: number | null }[];
}
export type CompraEscolhida = DadosCompra & { movimento: MovimentoTela };
/** Veio da tela da compra (escolheu o movimento)? Sem ele é o pedido da OS, do orçamento ou da obra, como sempre */
export const daTelaDaCompra = (d: DadosCompra): d is CompraEscolhida => !!d.movimento;

export const custosDosDados = (d: DadosCompra): CustosCompra =>
  ({ frete: d.frete ?? 0, seguro: d.seguro ?? 0, impostos: d.impostos ?? 0, outrasDespesas: d.outrasDespesas ?? 0, desconto: d.desconto ?? 0 });

/** O que falta para o movimento escolhido, por campo (vazio = pode gravar) */
export const errosDaCompra = (d: CompraEscolhida, fornecedorId: string | null | undefined, temFinanceiro: boolean, agora = new Date(), nova = false) => faltaNaCompra({
  ...d, nova, tipoCompra: d.tipoCompra ?? "PRODUTO", fornecedorId, gerarFinanceiro: d.gerarFinanceiro ?? true, parcelas: d.parcelas ?? [], custos: custosDosDados(d),
}, chaveDiaBR(agora), temFinanceiro);

/** Categoria, centro e conta: da empresa e ativos (o que já estava no pedido pode ficar). Recusa com ErroRefEmpresa */
export async function conferirClassificacao(d: DadosCompra, empresaId: string, atual?: { categoriaId: string | null; centroCustoId: string | null; contaBancariaId: string | null }) {
  await categoriaParaGravar(d.categoriaId || null, empresaId, atual?.categoriaId, "DESPESA");
  await validarRefEmpresa("centroCusto", d.centroCustoId, empresaId, "Centro de custo", { novoAtivo: true, manter: [atual?.centroCustoId] });
  await validarRefEmpresa("contaBancaria", d.contaBancariaId, empresaId, "Conta", { novoAtivo: true, manter: [atual?.contaBancariaId] });
}

/** As colunas da compra no pedido */
export function colunasDaCompra(d: CompraEscolhida) {
  return {
    tipoCompra: d.tipoCompra ?? "PRODUTO", ...(d.movimento !== "CANCELADA" && { movimento: d.movimento }),
    dataCompra: diaCivilDeChave(d.dataCompra), codigoReferencia: d.codigoReferencia?.trim() || null,
    categoriaId: d.categoriaId || null, centroCustoId: d.centroCustoId || null, contaBancariaId: d.contaBancariaId || null,
    formaPagamento: (d.formaPagamento || null) as FormaPagamento | null, ...custosDosDados(d),
    parcelas: (d.parcelas ?? []) as unknown as Prisma.InputJsonValue, gerarFinanceiro: d.gerarFinanceiro ?? true,
  };
}

/** Salvar como Compra: recebe tudo o que falta, com a data, os custos e as parcelas da tela */
export async function corpoParaReceberTudo(tx: Tx, pedidoId: string, d: CompraEscolhida, recemGravados?: readonly ItemRecemGravado[]): Promise<CorpoRecebimento> {
  // O pedido que nasceu nesta mesma transação já devolveu os itens, e nada dele foi recebido ainda: não lê de novo
  const itens = recemGravados ? recemGravados.map((i) => ({ ...i, vinculos: [], recebimentos: [] })).sort((x, y) => (x.id < y.id ? -1 : 1)) : await aplicarMedidas(tx, await tx.pedidoCompraItem.findMany({
    where: { pedidoId }, orderBy: { id: "asc" },
    select: { id: true, quantidade: true, valorEstimado: true, vinculos: { select: { quantidade: true } }, recebimentos: { select: { quantidade: true, quantidadeDevolvida: true } } },
  }));
  return {
    itens: itens.map((i) => ({
      pedidoItemId: i.id, quantidade: Math.max(0, Math.round((Number(i.quantidade) - recebidoDoItem(i)) * 10_000) / 10_000), valorUnitario: Number(i.valorEstimado ?? 0),
    })),
    ...custosDosDados(d), parcelas: 1, intervalo: "mensal", planoParcelas: d.parcelas ?? [], gerarFinanceiro: d.gerarFinanceiro ?? true,
    data: d.dataRecebimento ?? undefined, hora: d.horaRecebimento ?? undefined,
  };
}

/**
 * Repetir compra: o pedido recorrente com os itens desta compra (o cron do dia gera os próximos, e eles copiam a categoria,
 * os custos e o pagamento do último pedido da regra). Quem já repete fica com a regra dele.
 */
export async function criarRepeticao(tx: Tx, p: { empresaId: string; usuarioId: string; pedidoId: string; numero: string; dados: CompraEscolhida; fornecedorId: string | null }) {
  const r = p.dados.repetir;
  if (!r) return null;
  const fornecedor = p.fornecedorId ? await tx.fornecedor.findFirst({ where: { id: p.fornecedorId, empresaId: p.empresaId }, select: { nome: true } }) : null;
  const primeiro = p.dados.itens[0]?.descricao ?? p.numero;
  const regra = await tx.pedidoCompraRecorrencia.create({
    data: {
      empresaId: p.empresaId, nome: `${primeiro}${p.dados.itens.length > 1 ? ` e mais ${p.dados.itens.length - 1}` : ""}${fornecedor ? ` · ${fornecedor.nome}` : ""}`.slice(0, 120),
      fornecedorId: p.fornecedorId, compradorId: p.dados.compradorId || null, solicitanteId: p.usuarioId, criadoPorId: p.usuarioId,
      motivo: p.dados.motivo?.trim() || null, observacao: p.dados.observacao?.trim() || null, frequencia: r.frequencia, intervalo: r.intervalo,
      proximaEm: diaCivilDeChave(r.proximaEm)!, diaBase: diaBaseDaRegra(r.proximaEm, null), fimEm: diaCivilDeChave(r.fimEm ?? null),
      itens: { create: p.dados.itens.map((i, ordem) => ({ empresaId: p.empresaId, produtoId: i.produtoId || null, descricao: i.descricao, quantidade: i.quantidade, unidade: i.unidade, valorEstimado: i.valorEstimado ?? null, ordem, ...medidaNoCreate(p.empresaId, (i as ComMedida).medida) })) },
    },
    select: { id: true },
  });
  await tx.pedidoCompraInterno.update({ where: { id: p.pedidoId }, data: { recorrenciaId: regra.id } });
  return { id: regra.id, texto: textoFrequencia(r.frequencia, r.intervalo) };
}

const dataBR = (d: string | null | undefined) => (d ? d.split("-").reverse().join("/") : null);
const moeda = (n: number) => (n ? formatarMoeda(n) : null);
export const textoParcelas = (ps: readonly ParcelaPlano[]) => ps.map((p) => `${dataBR(p.vencimento)} ${formatarMoeda(p.valor)}`).join(", ") || null;

/** Os campos da compra em texto, para o histórico da edição (o que mudou) */
export function camposParaHistorico(c: {
  tipoCompra: string; movimento: MovimentoTela; dataCompra: string | null; codigoReferencia: string | null; categoria: string | null; centro: string | null; conta: string | null;
  formaPagamento: string | null; custos: CustosCompra; parcelas: readonly ParcelaPlano[]; gerarFinanceiro: boolean; total: number;
}): Record<string, string | null> {
  return {
    "Tipo de compra": LABEL_TIPO_COMPRA[c.tipoCompra as TipoCompra] ?? c.tipoCompra, "Tipo de movimento": LABEL_MOVIMENTO[c.movimento],
    "Data da compra": dataBR(c.dataCompra), "Código de referência": c.codigoReferencia, Categoria: c.categoria, "Centro de custo": c.centro, Conta: c.conta,
    "Forma de pagamento": c.formaPagamento ? LABELS_FORMA_PAGAMENTO[c.formaPagamento] ?? c.formaPagamento : null,
    Frete: moeda(c.custos.frete), Seguro: moeda(c.custos.seguro), Impostos: moeda(c.custos.impostos), "Outros custos": moeda(c.custos.outrasDespesas), Desconto: moeda(c.custos.desconto),
    Parcelas: textoParcelas(c.parcelas), "Gerar financeiro": c.gerarFinanceiro ? "Sim" : "Não", Total: moeda(c.total),
  };
}

/** Os textos de antes (o pedido como está) e de depois (o que a tela mandou) */
export async function historicoDaCompra(empresaId: string, antes: CompraDoPedidoTela, d: CompraEscolhida) {
  const [categoria, centro, conta] = await Promise.all([
    d.categoriaId ? prisma.categoriaFinanceira.findFirst({ where: { id: d.categoriaId, empresaId }, select: { nome: true } }) : null,
    d.centroCustoId ? prisma.centroCusto.findFirst({ where: { id: d.centroCustoId, empresaId }, select: { nome: true } }) : null,
    d.contaBancariaId ? prisma.contaBancaria.findFirst({ where: { id: d.contaBancariaId, empresaId }, select: { nome: true } }) : null,
  ]);
  return {
    antes: camposParaHistorico({ ...antes, categoria: antes.categoria?.nome ?? null, centro: antes.centroCusto?.nome ?? null, conta: antes.conta?.nome ?? null }),
    depois: camposParaHistorico({
      tipoCompra: d.tipoCompra ?? "PRODUTO", movimento: d.movimento, dataCompra: d.dataCompra ?? null, codigoReferencia: d.codigoReferencia?.trim() || null,
      categoria: categoria?.nome ?? null, centro: centro?.nome ?? null, conta: conta?.nome ?? null, formaPagamento: d.formaPagamento || null,
      custos: custosDosDados(d), parcelas: d.parcelas ?? [], gerarFinanceiro: d.gerarFinanceiro ?? true, total: totaisDaCompra(d.itens, custosDosDados(d)).total,
    }),
  };
}

/**
 * A compra já recebida mudou no que mexe com o estoque ou com as contas (itens, preços, custos, parcelas, datas,
 * fornecedor, classificação)? Só o código, o comprador, o motivo e a observação não pedem para lançar de novo.
 */
export function mexeNoLancamento(antes: { compra: CompraDoPedidoTela; fornecedorId: string | null; itens: readonly ItemPedidoTela[] }, d: CompraEscolhida, fornecedorId: string | null): boolean {
  const c = antes.compra;
  if (d.movimento !== "COMPRA") return true;
  const assinatura = (x: unknown) => JSON.stringify(x);
  const itens = (l: readonly { produtoId?: string | null; descricao: string; quantidade: number; unidade: string; valor: number | null }[]) => l.map((i) => [i.produtoId || null, i.descricao, i.quantidade, i.unidade, i.valor]);
  const parcelas = (ps: readonly ParcelaPlano[]) => ps.map((p) => [p.vencimento, Math.round(p.valor * 100)]);
  return assinatura([
    c.tipoCompra, antes.fornecedorId, c.dataCompra, c.categoria?.id ?? null, c.centroCusto?.id ?? null, c.conta?.id ?? null, c.formaPagamento, c.custos,
    parcelas(c.parcelas), c.gerarFinanceiro, c.recebidaEm?.data ?? null, c.recebidaEm?.hora ?? null,
    itens(antes.itens.map((i) => ({ ...i, valor: i.valorCompra ?? null }))),
  ]) !== assinatura([
    d.tipoCompra ?? "PRODUTO", fornecedorId, d.dataCompra ?? null, d.categoriaId || null, d.centroCustoId || null, d.contaBancariaId || null, d.formaPagamento || null, custosDosDados(d),
    parcelas(d.parcelas ?? []), d.gerarFinanceiro ?? true, d.dataRecebimento ?? null, d.horaRecebimento ?? null,
    itens(d.itens.map((i) => ({ ...i, valor: i.valorEstimado ?? null }))),
  ]);
}

/* ───────── A rota ───────── */

/** Permissão, campos e cadastros da tela da compra, num lugar só para criar e editar. Devolve a recusa ou null */
export async function recusaDaCompra(u: UsuarioPedido & { empresaId: string }, d: CompraEscolhida, p: {
  modulos: { financeiro: boolean }; recebida?: boolean; nova?: boolean; atual?: { categoriaId: string | null; centroCustoId: string | null; contaBancariaId: string | null };
}): Promise<NextResponse | null> {
  if ((d.movimento === "COMPRA" || p.recebida) && !podeVincularNf(u)) {
    return NextResponse.json({ erro: "Lançar ou alterar a compra precisa da permissão de gerenciar compras." }, { status: 403 });
  }
  const falta = errosDaCompra(d, d.fornecedorId, p.modulos.financeiro, new Date(), p.nova);
  if (Object.keys(falta).length) return errosNosCampos(falta);
  if (d.movimento === "CANCELADA" && !p.nova) return null;
  try { await conferirClassificacao(d, u.empresaId, p.atual); }
  catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }
  return null;
}

/** O erro do recebimento ou do estoque como resposta (o resto sobe) */
export function respostaDaCompra(e: unknown): NextResponse {
  if (e instanceof ErroRecebimento) return NextResponse.json({ erro: e.message, ...(e.repetida && REPETIDA) }, { status: e.status });
  if (e instanceof ErroEstoque) return NextResponse.json({ erro: e.message }, { status: 400 });
  if (e instanceof ErroMesFechado) return NextResponse.json({ erro: e.message, ...e.extra }, { status: e.status });
  throw e;
}

/**
 * A mesma compra chegando de novo (clique duplo, duas abas, duas pessoas): mesmo fornecedor, data, código e itens, há
 * menos de um dia. Chamar depois de reservar o número: a trava do contador põe as compras novas em fila.
 */
export async function recusarCompraRepetida(tx: Tx, p: { empresaId: string; dados: CompraEscolhida; fornecedorId: string | null; itens: readonly ItemDaCompra[] }): Promise<void> {
  const { movimento, dataCompra, codigoReferencia } = colunasDaCompra(p.dados);
  const recentes = await tx.pedidoCompraInterno.findMany({
    where: { empresaId: p.empresaId, fornecedorId: p.fornecedorId, movimento, dataCompra, codigoReferencia, status: { not: "CANCELADO" }, criadoEm: { gte: new Date(Date.now() - JANELA_DINHEIRO_MS) } },
    orderBy: { criadoEm: "desc" }, select: { numero: true, criadoEm: true, solicitante: { select: { nome: true } }, itens: { select: { id: true, produtoId: true, descricao: true, quantidade: true, valorEstimado: true } } },
  });
  await aplicarMedidas(tx, recentes.flatMap((r) => r.itens));
  const chave = (l: readonly ItemDaCompra[]) => JSON.stringify(l.map((i) => [i.produtoId || i.descricao.trim(), Number(i.quantidade), Number(i.valorEstimado ?? 0)].join("|")).sort());
  const igual = recentes.find((r) => chave(r.itens) === chave(p.itens));
  if (igual) throw new ErroRecebimento(409, msgRepetida(`${LABEL_MOVIMENTO[p.dados.movimento]} ${igual.numero}`, igual.solicitante?.nome, igual.criadoEm), true);
}
interface ItemRecemGravado { id: string; quantidade: unknown; valorEstimado: unknown }
interface ItemDaCompra { produtoId?: string | null; descricao: string; quantidade: unknown; valorEstimado?: unknown }

/** Salvar como Compra, depois do pedido gravado: recebe tudo na mesma transação e devolve os avisos do recebimento */
export async function lancarCompra(tx: Tx, p: { empresaId: string; usuarioId: string; pedidoId: string; dados: CompraEscolhida; modulos: { financeiro: boolean; estoque: boolean }; itens?: readonly ItemRecemGravado[] }) {
  return receberNaTransacao(tx, { empresaId: p.empresaId, usuarioId: p.usuarioId, pedidoId: p.pedidoId, modulos: p.modulos, confirmarRepetida: true, corpo: await corpoParaReceberTudo(tx, p.pedidoId, p.dados, p.itens) });
}
