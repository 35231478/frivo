/**
 * A medida da compra no banco (compra_item_medidas). Quem lê itens de compra passa por `aplicarMedidas`: a quantidade e o
 * valor do item saem exatos, na unidade do produto, e as contas de sempre seguem iguais. Sem a tabela (SQL ainda não
 * aplicado), valem as colunas do item, e excluir, devolver e desfazer funcionam do mesmo jeito.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { round2 } from "@/lib/arredondar";
import { arred3, arredFator, noEstoque, precisaDeMedida, temConversao, valorNoEstoque, type MedidaCompra } from "@/lib/compras/item-medida";

type Db = Prisma.TransactionClient | typeof prisma;

let existe = false;
/** A tabela já foi criada? O "sim" não muda mais; o "não" confere de novo */
export async function temMedidas(db: Db = prisma): Promise<boolean> {
  if (existe) return true;
  const [r] = await db.$queryRaw<{ ok: boolean }[]>`SELECT to_regclass('compra_item_medidas') IS NOT NULL AS ok`;
  return (existe = !!r?.ok);
}

export class ErroMedida extends Error { constructor(msg: string, readonly item: number) { super(msg); } }

interface ItemLido { id: string; quantidade: unknown; valorEstimado?: unknown; unidade?: string; recebimentos?: { quantidade?: unknown; valorUnitario?: unknown }[] }
export type ComMedida = { medida?: MedidaCompra | null };

const SELECT = { pedidoItemId: true, recorrenciaItemId: true, quantidadeCompra: true, unidadeCompra: true, fatorConversao: true, valorCompra: true, quantidade: true } as const;
type Linha = Prisma.CompraItemMedidaGetPayload<{ select: typeof SELECT }>;

/** A linha vale enquanto concorda com as colunas do item (outro caminho pode ter mudado só o item) */
function medidaDaLinha(l: Linha, i: ItemLido): { m: MedidaCompra; quantidade: number; valor: number | null } | null {
  const quantidade = Number(l.quantidade);
  if (round2(quantidade) !== round2(Number(i.quantidade))) return null;
  const m: MedidaCompra = { quantidade: Number(l.quantidadeCompra), unidade: l.unidadeCompra, fator: Number(l.fatorConversao), valor: l.valorCompra == null ? null : Number(l.valorCompra) };
  const valor = valorNoEstoque(m, quantidade);
  if (i.valorEstimado === undefined) return { m, quantidade, valor };
  const noItem = i.valorEstimado == null ? null : Number(i.valorEstimado);
  if ((valor == null ? null : round2(valor)) === noItem) return { m, quantidade, valor };
  return { m: { ...m, valor: noItem == null ? null : round2(noItem * m.fator) }, quantidade, valor: noItem };
}

async function aplicar<T extends ItemLido>(db: Db, itens: readonly T[], chave: "pedidoItemId" | "recorrenciaItemId"): Promise<(T & ComMedida)[]> {
  const lidos = itens as readonly (T & ComMedida)[];
  if (!lidos.length || !(await temMedidas(db))) return [...lidos];
  // sem-empresa: os itens já vêm do pedido ou da regra da empresa, lidos por quem chama
  const linhas = await db.compraItemMedida.findMany({ where: { [chave]: { in: [...new Set(lidos.map((i) => i.id))] } }, select: SELECT });
  const por = new Map(linhas.map((l) => [l[chave]!, l]));
  for (const i of lidos) {
    const l = por.get(i.id), x = l ? medidaDaLinha(l, i) : null;
    if (!x) continue;
    i.quantidade = new Prisma.Decimal(x.quantidade);
    if (i.valorEstimado != null && x.valor != null) i.valorEstimado = new Prisma.Decimal(x.valor);
    i.medida = temConversao(x.m, i.unidade ?? x.m.unidade) ? x.m : null;
    // O recebimento grava 4 casas: o preço do pedido volta inteiro, e o total da compra fecha no centavo
    for (const r of i.recebimentos ?? []) if (r.valorUnitario != null && x.valor != null && mesmoPreco(r.valorUnitario, x.valor)) r.valorUnitario = new Prisma.Decimal(x.valor);
  }
  return [...lidos];
}
/** O preço gravado com 4 casas é este */
export const mesmoPreco = (gravado: unknown, exato: number) => Math.abs(Number(gravado) - exato) < 0.00006;

/** O preço do recebimento por unidade do produto: inteiro, quando é o do pedido (3,3333 gravado → 3,33333…) */
export const precoExato = (gravado: unknown, pedidoItem: { valorEstimado?: unknown }) =>
  (pedidoItem.valorEstimado != null && mesmoPreco(gravado, Number(pedidoItem.valorEstimado)) ? Number(pedidoItem.valorEstimado) : Number(gravado));

/** Os itens do pedido com a quantidade e o valor exatos, e a medida da compra (muda os próprios itens e os devolve) */
export const aplicarMedidas = <T extends ItemLido>(db: Db, itens: readonly T[]) => aplicar(db, itens, "pedidoItemId");
export const aplicarMedidasDaRegra = <T extends ItemLido>(db: Db, itens: readonly T[]) => aplicar(db, itens, "recorrenciaItemId");

interface ItemDaTela { produtoId?: string | null; descricao: string; quantidade: number; unidade: string; valorEstimado?: number | null; fatorConversao?: number | null }
/**
 * Os itens que a tela mandou (na unidade da compra) como o pedido grava (na do produto), com a medida de quem precisa dela.
 * Sem fator, sem produto ou na mesma unidade, o item fica como veio.
 */
export async function itensParaGravar<T extends ItemDaTela>(db: Db, empresaId: string, itens: readonly T[]): Promise<(T & { medida: MedidaCompra | null })[]> {
  const ids = [...new Set(itens.filter((i) => i.fatorConversao && i.produtoId).map((i) => i.produtoId!))];
  const unidades = new Map(ids.length ? (await db.produto.findMany({ where: { empresaId, id: { in: ids } }, select: { id: true, unidade: true } })).map((p) => [p.id, p.unidade]) : []);
  const prontos = itens.map((i) => {
    const doProduto = i.fatorConversao && i.produtoId ? unidades.get(i.produtoId) : undefined;
    const m: MedidaCompra = { quantidade: arred3(i.quantidade), unidade: i.unidade, fator: 1, valor: i.valorEstimado == null ? null : round2(i.valorEstimado) };
    if (doProduto && temConversao(m, doProduto)) m.fator = arredFator(i.fatorConversao!);
    if (m.fator === 1 && !(doProduto && temConversao(m, doProduto))) return { ...i, quantidade: m.quantidade, medida: precisaDeMedida(m, i.unidade) ? m : null };
    return { ...i, quantidade: noEstoque(m), unidade: doProduto!, valorEstimado: valorNoEstoque(m), medida: m };
  });
  prontos.forEach((i, k) => { if (!(i.quantidade > 0)) throw new ErroMedida("A quantidade convertida fica menor que 0,001. Confira a conversão.", k); });
  if (!prontos.some((i) => i.medida) || (await temMedidas(db))) return prontos;
  // Sem a tabela: a 3ª casa arredonda, como sempre foi; a conversão é recusada, em vez de gravar outro total
  const k = prontos.findIndex((i) => i.medida && temConversao(i.medida, i.unidade));
  if (k >= 0) throw new ErroMedida(`Conversão de unidade indisponível. Informe a quantidade e o valor em ${prontos[k].unidade}.`, k);
  return prontos.map((i) => ({ ...i, medida: null }));
}

export const colunasDaMedida = (empresaId: string, m: MedidaCompra, quantidade = noEstoque(m)) =>
  ({ empresaId, quantidadeCompra: m.quantidade, unidadeCompra: m.unidade, fatorConversao: m.fator, valorCompra: m.valor, quantidade });
/** A medida de um item já lido, para gravar noutro (a repetição da compra): com conversão ou com a 3ª casa */
export function medidaParaCopiar(i: { quantidade: unknown; unidade: string; valorEstimado: unknown } & ComMedida): MedidaCompra | null {
  const m: MedidaCompra = i.medida ?? { quantidade: Number(i.quantidade), unidade: i.unidade, fator: 1, valor: i.valorEstimado == null ? null : Number(i.valorEstimado) };
  return precisaDeMedida(m, i.unidade) ? m : null;
}
/** Dentro do create do item: `...medidaNoCreate(empresaId, item.medida)` */
export const medidaNoCreate = (empresaId: string, m: MedidaCompra | null | undefined) => (m ? { medida: { create: colunasDaMedida(empresaId, m) } } : {});

/** Edição do item já gravado: a medida nova entra no lugar da anterior; sem ela, a anterior sai */
export async function gravarMedida(tx: Db, empresaId: string, pedidoItemId: string, m: MedidaCompra | null) {
  if (!(await temMedidas(tx))) return;
  if (!m) { await tx.compraItemMedida.deleteMany({ where: { pedidoItemId, empresaId } }); return; }
  const c = colunasDaMedida(empresaId, m);
  await tx.compraItemMedida.upsert({ where: { pedidoItemId }, create: { pedidoItemId, ...c }, update: c });
}

/** Muda a quantidade (na unidade do produto) de um item gravado, sem perder a conversão: 30 m + 6 m = 36 m, 2,4 rolos */
export async function mudarQuantidade(tx: Db, empresaId: string, pedidoItemId: string, quantidade: number) {
  const q = arred3(quantidade);
  const item = await tx.pedidoCompraItem.findUniqueOrThrow({ where: { id: pedidoItemId, pedido: { empresaId } }, select: { id: true, quantidade: true, unidade: true, valorEstimado: true } });
  const [i] = await aplicarMedidas(tx, [item]);
  const valor = i.valorEstimado == null ? null : round2(Number(i.valorEstimado));
  const m: MedidaCompra = i.medida ? { ...i.medida, quantidade: arred3(q / i.medida.fator) } : { quantidade: q, unidade: i.unidade, fator: 1, valor };
  const fica = precisaDeMedida(m, i.unidade) && (await temMedidas(tx));
  const doItem = fica ? valorNoEstoque(m, q) : valor;
  await tx.pedidoCompraItem.update({ where: { id: pedidoItemId, pedido: { empresaId } }, data: { quantidade: q, ...(doItem != null && { valorEstimado: round2(doItem) }) } });
  if (!(await temMedidas(tx))) return;
  if (!fica) { await tx.compraItemMedida.deleteMany({ where: { pedidoItemId, empresaId } }); return; }
  const c = colunasDaMedida(empresaId, m, q);
  await tx.compraItemMedida.upsert({ where: { pedidoItemId }, create: { pedidoItemId, ...c }, update: c });
}

/** O preço combinado por unidade da compra (a cotação do fornecedor) */
export async function mudarValorDaCompra(tx: Db, empresaId: string, pedidoItemId: string, valor: number) {
  const item = await tx.pedidoCompraItem.findUniqueOrThrow({ where: { id: pedidoItemId, pedido: { empresaId } }, select: { id: true, quantidade: true, unidade: true, valorEstimado: true } });
  const [i] = await aplicarMedidas(tx, [item]);
  const m = i.medida ? { ...i.medida, valor: round2(valor) } : null;
  const q = Number(i.quantidade);
  await tx.pedidoCompraItem.update({ where: { id: pedidoItemId, pedido: { empresaId } }, data: { valorEstimado: m ? round2(valorNoEstoque(m, q)!) : valor } });
  if (await temMedidas(tx)) await tx.compraItemMedida.updateMany({ where: { pedidoItemId, empresaId }, data: { valorCompra: round2(valor) } });
}
