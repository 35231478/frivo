/**
 * A LISTA DE COMPRAS como no Conta Azul: a cotação, o pedido, a compra, a cancelada e a regra recorrente na mesma lista,
 * com a faixa por tipo de movimento, o período pela data da compra e a busca pelo valor e pelo número da nota. A nota
 * lançada sem pedido também é uma compra: entra pela data de emissão e abre em Notas de compras.
 * Empresa SEMPRE a da sessão (quem chama passa).
 */
import { ignorarAcento } from "@/lib/busca-sem-acento";
import { Prisma, type StatusPedidoCompra } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { lerPorPartes } from "@/lib/ler-por-partes";
import { chaveDiaBR, chaveDiaCivil, diaCivilDeChave } from "@/lib/fuso";
import { pode, podeVerNotasRecebidas, type Permissoes } from "@/lib/permissoes";
import { janela, lerPaginacao, paginaValida } from "@/lib/listagem";
import { wherePedidosCompra } from "@/lib/listas/filtros";
import { lerPeriodo, type Periodo } from "@/lib/periodo";
import { temModulo } from "@/lib/modulos/servidor";
import { devolucoesDasNotas } from "@/lib/compras/devolucao-nota-server";
import { temMedidas } from "@/lib/compras/item-medida-server";
import { comoComprou } from "@/lib/compras/item-medida";
import { INCLUDE_PEDIDO, comMedidas, pedidoParaTela } from "@/lib/compras/pedido-server";
import { listarRecorrencias, type RecorrenciaTela } from "@/lib/compras/recorrencia-server";
import { FAIXAS_COMPRA, faixaDaUrl, movimentoDoPedido, totaisDaCompra, valorDigitado, SEM_CUSTOS, type FaixaCompra, type MovimentoTela, type TipoCompra } from "@/lib/compras/movimento";
import { podeVincularNf, type PedidoTela, type StatusPedido, type UsuarioPedido } from "@/lib/compras/pedido";

type SP = Record<string, string | undefined>;

/** Uma linha da lista: a compra (qualquer movimento) */
export interface LinhaCompra {
  id: string; numero: string; status: StatusPedido; statusEm: string; movimento: MovimentoTela; tipoCompra: TipoCompra;
  data: string; previsao: string | null; notas: { id: string; numero: string; serie: string | null; servico?: boolean }[];
  fornecedor: { nome: string; email: string | null; telefone: string | null } | null;
  /** A nota lançada sem pedido também é uma compra (como no Conta Azul): sem número de pedido, abre a nota */
  avulsa?: boolean;
  valor: number | null; itens: string; origem: PedidoTela["origem"]; motivo: string | null; comprador: string | null; tokenPublico: string;
  podeAlterar: boolean; podeReceber: boolean; podeEnviar: boolean; podeDuplicar: boolean; podeExcluir: boolean;
  /** A nota sem pedido com algo que ainda pode voltar ao fornecedor */
  podeDevolver?: boolean;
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
  // A quantidade e o valor exatos da medida da compra (a mesma conferência de item-medida-server)
  const itens = (await temMedidas()) ? Prisma.sql`(
        SELECT b.id, b.pedido_id, b.valor_real, CASE WHEN m.id IS NULL THEN b.quantidade ELSE m.quantidade END AS quantidade,
          CASE WHEN m.valor_compra IS NOT NULL AND ROUND(m.quantidade_compra * m.valor_compra / m.quantidade, 2) = b.valor_estimado THEN m.quantidade_compra * m.valor_compra / m.quantidade ELSE b.valor_estimado END AS valor_estimado
        FROM pedidos_compra_item b LEFT JOIN compra_item_medidas m ON m.pedido_item_id = b.id AND m.quantidade > 0 AND ROUND(m.quantidade, 2) = b.quantidade WHERE b.pedido_id = p.id)` : Prisma.sql`pedidos_compra_item`;
  const r = await prisma.$queryRaw<{ id: string }[]>`
    SELECT p.id FROM pedidos_compra_interno p
    LEFT JOIN LATERAL (
      SELECT SUM(CASE WHEN x.q > 0 THEN ROUND(x.v, 2) + ROUND(GREATEST(0, i.quantidade - x.q) * COALESCE(i.valor_estimado, x.v / x.q), 2)
        ELSE ROUND(i.quantidade * COALESCE(i.valor_real, i.valor_estimado, 0), 2) END) AS real, SUM(ROUND(i.quantidade * COALESCE(i.valor_estimado, 0), 2)) AS estimado
      FROM ${itens} i LEFT JOIN LATERAL (
        SELECT SUM(y.q) AS q, SUM(y.q * y.vu) AS v FROM (
          SELECT vi.quantidade AS q, vi.valor_unitario AS vu FROM pedido_compra_vinculos vi WHERE vi.pedido_item_id = i.id
          UNION ALL SELECT ri.quantidade - ri.quantidade_devolvida, ri.valor_unitario FROM pedidos_compra_recebimento_itens ri WHERE ri.pedido_item_id = i.id) y
      ) x ON true
      WHERE i.pedido_id = p.id
    ) t ON true
    WHERE p.empresa_id = ${empresaId} AND (
      t.real + p.frete + p.seguro + p.impostos + p.outras_despesas - p.desconto = ${valor}
      OR t.estimado + p.frete + p.seguro + p.impostos + p.outras_despesas - p.desconto = ${valor}
      OR EXISTS (SELECT 1 FROM pedidos_compra_recebimentos rc WHERE rc.pedido_id = p.id AND rc.valor_total = ${valor})
      OR EXISTS (SELECT 1 FROM pedido_compra_vinculos v JOIN notas_compra n ON n.id = v.nota_id WHERE v.pedido_id = p.id AND n.valor_total = ${valor}))`;
  return r.map((x) => x.id);
}

/** As notas lançadas sem pedido. Filtro que só existe no pedido (situação, origem, comprador, abertos, serviço) tira todas */
function whereNotasSemPedido(u: UsuarioPedido & { empresaId: string }, sp: SP, periodo: Periodo, valor: number | null): Prisma.NotaCompraWhereInput | null {
  if (sp.status || sp.origem || sp.compradorId || sp.abertos === "1" || sp.tipo === "SERVICO" || !podeVerNotasRecebidas(u.permissoes as Permissoes, u.role)) return null;
  const q = sp.q?.trim(), c = { contains: q, mode: "insensitive" as const };
  return {
    empresaId: u.empresaId, status: "LANCADA", pedidoCompraId: null, vinculosPedido: { none: {} },
    ...((periodo.gte || periodo.lt) && { dataEmissao: { ...(periodo.gte && { gte: periodo.gte }), ...(periodo.lt && { lt: periodo.lt }) } }),
    ...(q && { OR: [{ numero: c }, { emitenteNome: c }, { fornecedor: { nome: c } }, { itens: { some: { descricaoFornecedor: c } } }, ...(valor == null ? [] : [{ valorTotal: valor }])] }),
  };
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
  where: { status: { not: "CANCELADO" } }, orderBy: { numero: "asc" },
  select: { numero: true, notasRecebidas: { where: { tipo: "NFSE" }, select: { id: true, numero: true, serie: true } } },
} satisfies Prisma.PedidoCompraInterno$contasPagarArgs;

const SELECT_AVULSA = {
  id: true, numero: true, serie: true, dataEmissao: true, valorTotal: true, emitenteNome: true, lancadaEm: true, criadoEm: true,
  fornecedor: { select: { nome: true } }, itens: { orderBy: { numeroItem: "asc" }, select: { descricaoFornecedor: true, quantidade: true, unidade: true } },
} satisfies Prisma.NotaCompraSelect;

/** A nota lançada sem pedido, como linha da lista: compra concluída, que se abre em Notas de compras */
function linhaDaNota(n: Prisma.NotaCompraGetPayload<{ select: typeof SELECT_AVULSA }>, podeDevolver: boolean, gerencia: boolean): LinhaCompra {
  return {
    id: n.id, avulsa: true, numero: "", status: "CONCLUIDO", statusEm: (n.lancadaEm ?? n.criadoEm).toISOString(), movimento: "COMPRA", tipoCompra: "PRODUTO",
    data: chaveDiaBR(n.dataEmissao), previsao: null, notas: [{ id: n.id, numero: n.numero, serie: n.serie }],
    fornecedor: { nome: n.fornecedor?.nome ?? n.emitenteNome, email: null, telefone: null }, valor: Number(n.valorTotal),
    itens: n.itens.map((i) => `${i.descricaoFornecedor} (${Number(i.quantidade).toLocaleString("pt-BR")} ${i.unidade})`).join(", "),
    origem: { tipo: "AVULSO", os: null, orcamento: null }, motivo: null, comprador: null, tokenPublico: "",
    podeAlterar: gerencia, podeReceber: false, podeEnviar: false, podeDuplicar: gerencia, podeExcluir: gerencia, podeDevolver,
  };
}

/** As notas da página que esta pessoa pode devolver ao fornecedor, com as regras do botão da nota: Estoque › gerenciar, o fluxo de caixa e saldo a devolver */
async function notasQueDevolvem(u: UsuarioPedido & { empresaId: string; somenteLeitura?: boolean }, notas: readonly { id: string; valorTotal: unknown }[]): Promise<Set<string>> {
  const p = u.permissoes as Permissoes;
  if (!notas.length || u.somenteLeitura || !pode(p, "estoque", "gerenciar", u.role)) return new Set();
  if (!pode(p, "financeiro", "fluxoCaixa", u.role) && (await temModulo(u.empresaId, "financeiro"))) return new Set();
  const devolucoes = await devolucoesDasNotas(u.empresaId, notas);
  return new Set(notas.filter((n) => devolucoes.get(n.id)?.itens.some((i) => i.quantidade - i.devolvido > 1e-6)).map((n) => n.id));
}

/** Os pedidos e as notas, já em ordem cada um, numa lista só pela data (a mais nova primeiro; pedido sem data, no fim) */
function intercalar(pedidos: { id: string; dataCompra: Date | null }[], notas: { id: string; dataEmissao: Date }[]): string[] {
  const linhas = [
    ...pedidos.map((p) => ({ id: p.id, dia: p.dataCompra ? chaveDiaCivil(p.dataCompra) : "" })),
    ...notas.map((n) => ({ id: n.id, dia: chaveDiaBR(n.dataEmissao) })),
  ];
  return linhas.sort((a, b) => (a.dia < b.dia ? 1 : a.dia > b.dia ? -1 : 0)).map((l) => l.id);
}

export async function carregarCompras(u: UsuarioPedido & { empresaId: string; somenteLeitura?: boolean }, sp: SP, agora = new Date()) {
  const { empresaId } = u;
  const periodo = periodoCompras(sp, agora);
  const valor = valorDigitado(sp.q);
  const [peloValor, todas] = await Promise.all([valor == null ? [] : idsPeloValor(empresaId, valor), listarRecorrencias(empresaId)]);
  // A faixa mostra a cancelada: o "só com cancelados" da busca antiga não esconde nada aqui
  const base = await ignorarAcento("PedidoCompraInterno", empresaId, wherePedidosCompra(empresaId, { ...sp, cancelados: "1" }, { ids: peloValor }) as Prisma.PedidoCompraInternoWhereInput);
  const doPeriodo = whereDoPeriodo(periodo);
  const filtro: Prisma.PedidoCompraInternoWhereInput = { AND: [base, ...(doPeriodo ? [doPeriodo] : [])] };
  const regras = regrasDaLista(todas, sp, periodo);
  const daNota = whereNotasSemPedido(u, sp, periodo, valor);

  const [grupos, avulsas] = await Promise.all([
    prisma.pedidoCompraInterno.groupBy({ by: ["status", "movimento"], where: filtro, _count: { _all: true } }),
    !daNota ? [] : prisma.notaCompra.findMany({
      where: await ignorarAcento("NotaCompra", empresaId, daNota), orderBy: [{ dataEmissao: "desc" }, { id: "asc" }], select: { id: true, dataEmissao: true },
    }),
  ]);
  const faixas = Object.fromEntries(FAIXAS_COMPRA.map((f) => [f, 0])) as Record<FaixaCompra, number>;
  for (const g of grupos) { const m = movimentoDoPedido(g); faixas[m] += g._count._all; faixas.TODOS += g._count._all; }
  faixas.COMPRA += avulsas.length; faixas.TODOS += avulsas.length;
  faixas.RECORRENTE = regras.length; faixas.TODOS += regras.length;

  const faixa = faixaDaUrl(sp.mov);
  const total = faixas[faixa];
  const { pagina: pedida, porPagina } = lerPaginacao(sp);
  const pagina = paginaValida(pedida, porPagina, total);
  // As regras vêm antes das compras; a página corta as duas como uma lista só
  const { skip, take } = janela(pagina, porPagina);
  const daPagina = faixa === "TODOS" || faixa === "RECORRENTE" ? regras.slice(skip, skip + take) : [];
  const antes = faixa === "TODOS" ? regras.length : 0;
  const onde: Prisma.PedidoCompraInternoWhereInput = faixa === "TODOS" || faixa === "RECORRENTE" ? filtro : { AND: [filtro, WHERE_FAIXA[faixa]] };
  const corte = { skip: Math.max(0, skip - antes), take: take - daPagina.length };
  const ORDEM = [{ dataCompra: { sort: "desc", nulls: "last" } }, { criadoEm: "desc" }, { id: "asc" }] satisfies Prisma.PedidoCompraInternoOrderByWithRelationInput[];
  // Com nota sem pedido no meio, as duas listas entram na ordem pela data antes de cortar a página
  const comNotas = avulsas.length > 0 && corte.take > 0 && (faixa === "TODOS" || faixa === "COMPRA");
  const chaves = !comNotas ? null : intercalar(
    await prisma.pedidoCompraInterno.findMany({ where: onde, orderBy: ORDEM, select: { id: true, dataCompra: true } }), avulsas,
  ).slice(corte.skip, corte.skip + corte.take);
  const [pedidos, notas] = await Promise.all([
    faixa === "RECORRENTE" || corte.take === 0 ? [] : lerPorPartes({
      where: chaves ? { empresaId, id: { in: chaves } } : onde, orderBy: ORDEM, ...(chaves ? {} : corte),
      include: { ...INCLUDE_PEDIDO, notasCompra: { select: { id: true, numero: true, serie: true, emitenteNome: true, dataEmissao: true, lancadaPelaCompra: true } }, contasPagar: SELECT_NFSE },
    } satisfies Prisma.PedidoCompraInternoFindManyArgs, (a) => prisma.pedidoCompraInterno.findMany(a), 4),
    !chaves ? [] : prisma.notaCompra.findMany({ where: { empresaId, id: { in: chaves } }, select: SELECT_AVULSA }),
  ]);
  await comMedidas(pedidos);
  const dosPedidos = pedidos.map((p): LinhaCompra => {
    const t = pedidoParaTela(p, u);
    return {
      id: t.id, numero: t.numero, status: t.status, statusEm: t.statusEm, movimento: t.compra!.movimento, tipoCompra: t.compra!.tipoCompra,
      data: t.compra!.dataCompra ?? chaveDiaBR(p.criadoEm), previsao: t.prazoNecessario, 
      // A NF-e pode estar ligada por item ou ao pedido inteiro; a NFS-e chega pela conta a pagar da compra de serviço
      notas: [...new Map([
        ...p.vinculos.map(({ nota: { id, numero, serie } }) => ({ id, numero, serie })), ...p.notasCompra.map(({ id, numero, serie }) => ({ id, numero, serie })),
        ...p.contasPagar.flatMap((c) => c.notasRecebidas.map((n) => ({ ...n, servico: true }))),
      ].map((n) => [n.id, n])).values()],
      fornecedor: t.fornecedor ? { nome: t.fornecedor.nome, email: t.fornecedor.email ?? null, telefone: t.fornecedor.telefone ?? null } : null,
      valor: valorDaLinha(t), itens: t.itens.map((i) => ({ descricao: i.descricao, ...comoComprou(i) })).map((i) => `${i.descricao} (${i.quantidade.toLocaleString("pt-BR")} ${i.unidade})`).join(", "),
      origem: t.origem, motivo: t.motivo ?? null, comprador: t.comprador?.nome ?? null, tokenPublico: t.tokenPublico,
      podeAlterar: t.compra!.podeAlterar, podeReceber: !!t.podeReceber, podeEnviar: !!t.podeEnviar, podeDuplicar: !!t.podeDuplicar, podeExcluir: !!t.podeExcluir,
    };
  });
  const devolvem = await notasQueDevolvem(u, notas);
  const lugar = new Map(chaves?.map((id, k) => [id, k]));
  const linhas = chaves ? [...dosPedidos, ...notas.map((n) => linhaDaNota(n, devolvem.has(n.id), podeVincularNf(u)))].sort((a, b) => lugar.get(a.id)! - lugar.get(b.id)!) : dosPedidos;
  return { linhas, regras: daPagina, faixas, faixa, total, pagina, porPagina, periodo };
}
