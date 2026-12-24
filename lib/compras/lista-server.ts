/**
 * A LISTA DE COMPRAS como no Conta Azul: a cotação, o pedido, a compra, a cancelada e a regra recorrente na mesma lista,
 * com a faixa por tipo de movimento, o período pela data da compra e a busca pelo valor e pelo número da nota.
 * Empresa SEMPRE a da sessão (quem chama passa).
 */
import { ignorarAcento } from "@/lib/busca-sem-acento";
import { Prisma, type StatusPedidoCompra } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, diaCivilDeChave } from "@/lib/fuso";
import { janela, lerPaginacao, paginaValida } from "@/lib/listagem";
import { wherePedidosCompra } from "@/lib/listas/filtros";
import { lerPeriodo, type Periodo } from "@/lib/periodo";
import { INCLUDE_PEDIDO, pedidoParaTela } from "@/lib/compras/pedido-server";
import { listarRecorrencias, type RecorrenciaTela } from "@/lib/compras/recorrencia-server";
import { FAIXAS_COMPRA, faixaDaUrl, movimentoDoPedido, totaisDaCompra, valorDigitado, SEM_CUSTOS, type FaixaCompra, type MovimentoTela, type TipoCompra } from "@/lib/compras/movimento";
import type { PedidoTela, StatusPedido, UsuarioPedido } from "@/lib/compras/pedido";

type SP = Record<string, string | undefined>;

/** Uma linha da lista: a compra (qualquer movimento) */
export interface LinhaCompra {
  id: string; numero: string; status: StatusPedido; statusEm: string; movimento: MovimentoTela; tipoCompra: TipoCompra;
  data: string; previsao: string | null; notas: { id: string; numero: string; serie: string | null; servico?: boolean }[];
  fornecedor: { nome: string; email: string | null; telefone: string | null } | null;
  valor: number | null; itens: string; origem: PedidoTela["origem"]; motivo: string | null; comprador: string | null; tokenPublico: string;
  podeAlterar: boolean; podeReceber: boolean; podeEnviar: boolean; podeDuplicar: boolean; podeExcluir: boolean;
}

/** Aberto pelo sino, por um aviso ou pelo filtro de situação: sem mês escolhido, procura em todo o período */
export const periodoCompras = (sp: SP, agora = new Date()): Periodo =>
  lerPeriodo(sp, agora, { permitirTodos: true, padrao: sp.abertos === "1" || sp.status || sp.origem || sp.compradorId ? "todos" : "mes" });

/** A data da compra; no pedido antigo, sem ela, o dia em que foi criado */
function whereDoPeriodo(p: Periodo): Prisma.PedidoCompraInternoWhereInput | null {
  if (!p.gte && !p.lt) return null;
  const { de, ate } = p.dias ?? {};
  return { OR: [
    { dataCompra: { ...(de && { gte: diaCivilDeChave(de)! }), ...(ate && { lte: diaCivilDeChave(ate)! }) } },
    { dataCompra: null, criadoEm: { ...(p.gte && { gte: p.gte }), ...(p.lt && { lt: p.lt }) } },
  ] };
}

const FECHADOS: StatusPedidoCompra[] = ["CANCELADO", "CONCLUIDO", "ENTREGUE"];
/** O mesmo que movimentoDoPedido, escrito para o banco */
const COTACAO: Prisma.PedidoCompraInternoWhereInput = {
  status: { notIn: [...FECHADOS, "PARCIAL"] }, OR: [{ movimento: "COTACAO" }, { status: "COTANDO", OR: [{ movimento: null }, { movimento: "COMPRA" }] }],
};
const WHERE_FAIXA: Record<Exclude<FaixaCompra, "TODOS" | "RECORRENTE">, Prisma.PedidoCompraInternoWhereInput> = {
  COTACAO,
  // Escrito pelo que é, e não como NOT da cotação: no banco, o movimento vazio (pedido antigo) sumiria do NOT
  PEDIDO: { OR: [
    { status: "PARCIAL" },
    { status: { notIn: FECHADOS }, movimento: "PEDIDO" },
    { status: { notIn: [...FECHADOS, "COTANDO"] }, OR: [{ movimento: null }, { movimento: "COMPRA" }] },
  ] },
  COMPRA: { status: { in: ["CONCLUIDO", "ENTREGUE"] } },
  CANCELADA: { status: "CANCELADO" },
};

/** As compras com este total (o do recebimento ou o combinado no pedido): "489,80" na busca */
async function idsPeloValor(empresaId: string, valorBuscado: number): Promise<string[]> {
  const valor = new Prisma.Decimal(valorBuscado);
  const r = await prisma.$queryRaw<{ id: string }[]>`
    SELECT p.id FROM pedidos_compra_interno p
    LEFT JOIN LATERAL (
      SELECT SUM(CASE WHEN x.q > 0 THEN ROUND(x.v, 2) + ROUND(GREATEST(0, i.quantidade - x.q) * COALESCE(i.valor_estimado, x.v / x.q), 2)
        ELSE ROUND(i.quantidade * COALESCE(i.valor_real, i.valor_estimado, 0), 2) END) AS real, SUM(ROUND(i.quantidade * COALESCE(i.valor_estimado, 0), 2)) AS estimado
      FROM pedidos_compra_item i LEFT JOIN LATERAL (
        SELECT SUM(y.q) AS q, SUM(y.q * y.vu) AS v FROM (
          SELECT vi.quantidade AS q, vi.valor_unitario AS vu FROM pedido_compra_vinculos vi WHERE vi.pedido_item_id = i.id
          UNION ALL SELECT ri.quantidade - ri.quantidade_devolvida, ri.valor_unitario FROM pedidos_compra_recebimento_itens ri WHERE ri.pedido_item_id = i.id) y
      ) x ON true
      WHERE i.pedido_id = p.id
    ) t ON true
    WHERE p.empresa_id = ${empresaId} AND (
      t.real + p.frete + p.seguro + p.impostos + p.outras_despesas - p.desconto = ${valor}
      OR t.estimado + p.frete + p.seguro + p.impostos + p.outras_despesas - p.desconto = ${valor}
      OR EXISTS (SELECT 1 FROM pedidos_compra_recebimentos rc WHERE rc.pedido_id = p.id AND rc.valor_total = ${valor}))`;
  return r.map((x) => x.id);
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const valorDaRegra = (r: Pick<RecorrenciaTela, "itens">) => totaisDaCompra(r.itens, SEM_CUSTOS).total;

/** As regras recorrentes que passam nos filtros da lista. Filtro que só existe no pedido (situação, origem) tira todas */
function regrasDaLista(regras: RecorrenciaTela[], sp: SP, periodo: Periodo): RecorrenciaTela[] {
  if (sp.status || sp.origem || sp.abertos === "1" || sp.tipo === "SERVICO") return [];
  const q = semAcento(sp.q?.trim() ?? ""), valor = valorDigitado(sp.q);
  const { de, ate } = periodo.dias ?? {};
  // A regra aparece nos períodos em que valeu: da criação (ou da próxima data, se antes) até o fim
  return regras.filter((r) =>
    (!sp.compradorId || r.compradorId === sp.compradorId) && (!de || !r.fimEm || r.fimEm >= de) && (!ate || r.desde <= ate || r.proximaEm <= ate)
    && (!q || (valor != null && valorDaRegra(r) === valor) || semAcento([r.nome, r.fornecedor?.nome, r.motivo, ...r.itens.map((i) => i.descricao)].join(" ")).includes(q)));
}

/** O total que a lista mostra, o mesmo do detalhe; sem preço nenhum, null */
function valorDaLinha(p: PedidoTela): number | null {
  return p.itens.some((i) => i.valorPago != null || i.valorCompra != null) ? p.compra!.resumo!.total : null;
}

const SELECT_NFSE = {
  where: { status: { not: "CANCELADO" }, notasRecebidas: { some: { tipo: "NFSE" } } },
  select: { notasRecebidas: { where: { tipo: "NFSE" }, select: { id: true, numero: true, serie: true } } },
} satisfies Prisma.PedidoCompraInterno$contasPagarArgs;

export async function carregarCompras(u: UsuarioPedido & { empresaId: string }, sp: SP, agora = new Date()) {
  const { empresaId } = u;
  const periodo = periodoCompras(sp, agora);
  const valor = valorDigitado(sp.q);
  const [peloValor, todas] = await Promise.all([valor == null ? [] : idsPeloValor(empresaId, valor), listarRecorrencias(empresaId)]);
  // A faixa mostra a cancelada: o "só com cancelados" da busca antiga não esconde nada aqui
  const base = await ignorarAcento("PedidoCompraInterno", empresaId, wherePedidosCompra(empresaId, { ...sp, cancelados: "1" }, { ids: peloValor }) as Prisma.PedidoCompraInternoWhereInput);
  const doPeriodo = whereDoPeriodo(periodo);
  const filtro: Prisma.PedidoCompraInternoWhereInput = { AND: [base, ...(doPeriodo ? [doPeriodo] : [])] };
  const regras = regrasDaLista(todas, sp, periodo);

  const grupos = await prisma.pedidoCompraInterno.groupBy({ by: ["status", "movimento"], where: filtro, _count: { _all: true } });
  const faixas = Object.fromEntries(FAIXAS_COMPRA.map((f) => [f, 0])) as Record<FaixaCompra, number>;
  for (const g of grupos) { const m = movimentoDoPedido(g); faixas[m] += g._count._all; faixas.TODOS += g._count._all; }
  faixas.RECORRENTE = regras.length; faixas.TODOS += regras.length;

  const faixa = faixaDaUrl(sp.mov);
  const total = faixas[faixa];
  const { pagina: pedida, porPagina } = lerPaginacao(sp);
  const pagina = paginaValida(pedida, porPagina, total);
  // As regras vêm antes das compras; a página corta as duas como uma lista só
  const { skip, take } = janela(pagina, porPagina);
  const daPagina = faixa === "TODOS" || faixa === "RECORRENTE" ? regras.slice(skip, skip + take) : [];
  const antes = faixa === "TODOS" ? regras.length : 0;
  const pedidos = faixa === "RECORRENTE" || take === daPagina.length ? [] : await prisma.pedidoCompraInterno.findMany({
    where: faixa === "TODOS" ? filtro : { AND: [filtro, WHERE_FAIXA[faixa]] },
    include: { ...INCLUDE_PEDIDO, notasCompra: { select: { id: true, numero: true, serie: true } }, contasPagar: SELECT_NFSE }, orderBy: [{ dataCompra: { sort: "desc", nulls: "last" } }, { criadoEm: "desc" }, { id: "asc" }], skip: Math.max(0, skip - antes), take: take - daPagina.length,
  });
  const linhas: LinhaCompra[] = pedidos.map((p) => {
    const t = pedidoParaTela(p, u);
    return {
      id: t.id, numero: t.numero, status: t.status, statusEm: t.statusEm, movimento: t.compra!.movimento, tipoCompra: t.compra!.tipoCompra,
      data: t.compra!.dataCompra ?? chaveDiaBR(p.criadoEm), previsao: t.prazoNecessario, 
      // A NF-e pode estar ligada por item ou ao pedido inteiro; a NFS-e chega pela conta a pagar da compra de serviço
      notas: [...new Map([
        ...p.vinculos.map(({ nota: { id, numero, serie } }) => ({ id, numero, serie })), ...p.notasCompra,
        ...p.contasPagar.flatMap((c) => c.notasRecebidas.map((n) => ({ ...n, servico: true }))),
      ].map((n) => [n.id, n])).values()],
      fornecedor: t.fornecedor ? { nome: t.fornecedor.nome, email: t.fornecedor.email ?? null, telefone: t.fornecedor.telefone ?? null } : null,
      valor: valorDaLinha(t), itens: t.itens.map((i) => `${i.descricao} (${i.quantidade.toLocaleString("pt-BR")} ${i.unidade})`).join(", "),
      origem: t.origem, motivo: t.motivo ?? null, comprador: t.comprador?.nome ?? null, tokenPublico: t.tokenPublico,
      podeAlterar: t.compra!.podeAlterar, podeReceber: !!t.podeReceber, podeEnviar: !!t.podeEnviar, podeDuplicar: !!t.podeDuplicar, podeExcluir: !!t.podeExcluir,
    };
  });
  return { linhas, regras: daPagina, faixas, faixa, total, pagina, porPagina, periodo };
}
