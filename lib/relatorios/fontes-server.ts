/**
 * A busca das fontes do montador (lib/relatorios/fontes.ts): cada fonte devolve os registros do período, só da empresa de
 * quem chama, pelas MESMAS funções dos relatórios que já existem (o total de um bate com o do outro). Quem chama já
 * conferiu que a pessoa abre o relatório; aqui valem os recortes por pessoa: os lados que ela vê, a folha de pagamento
 * e o custo de compra.
 */
import { prisma } from "@/lib/prisma";
import { hojeBR, lerPeriodo, periodoTela, type Periodo, type PeriodoTela } from "@/lib/periodo";
import { custosMedios } from "@/lib/estoque/custo";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { notasDeCompra } from "@/lib/financeiro/compras-relatorio-server";
import { hrefDaCompra, itensDaNota, repartirCompra } from "@/lib/financeiro/compras-detalhe";
import { dividirPeloRateio } from "@/lib/financeiro/dre-centros";
import { ROTULO_ORIGEM_EXTRATO, ROTULO_SITUACAO_EXTRATO, ROTULO_TIPO_EXTRATO, pessoaDaLinha, tipoDaLinha, type OrigemLancamento } from "@/lib/financeiro/extrato";
import { extratoDaEmpresa } from "@/lib/financeiro/extrato-server";
import { temRateio } from "@/lib/financeiro/rateio";
import { rateiosPorConta } from "@/lib/financeiro/rateio-categorias-server";
import { contaDaLinha } from "@/lib/financeiro/extrato-acoes";
import { categoriasDaLinha, centrosDaLinha } from "@/lib/financeiro/rateio-filtro";
import { parcelasDaRelacao, parcelasPorData, ladosPermitidos } from "@/lib/financeiro/relacao-contas-server";
import type { ParcelaRelacao } from "@/lib/financeiro/relacao-contas";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { itensDaVenda, ROTULO_SITUACAO, situacaoDaVenda, SITUACAO_ZERO } from "@/lib/financeiro/vendas-detalhe";
import { diasDaBusca, itensDasVendas, vendasDaEmpresa } from "@/lib/financeiro/vendas-relatorios-server";
import type { Venda } from "@/lib/financeiro/vendas-relatorios";
import { detalhesDasVendas, type DetalheVenda } from "@/lib/financeiro/vendas-notas-server";
import type { Permissoes } from "@/lib/permissoes";
import type { Registro } from "@/lib/relatorios/montador";
import type { Base, Fonte } from "@/lib/relatorios/fontes";
import { totalDaConta } from "@/lib/arredondar";

export interface QuemPede { id?: string | null; permissoes: Permissoes | null | undefined; role?: string }
export interface PedidoFonte { empresaId: string; sp: Record<string, string | undefined>; quem: QuemPede; agora: Date; base: Base; periodoPadrao: "ano" | "mes" }
export interface RegistrosDaFonte {
  periodo: PeriodoTela;
  registros: Registro[];
  /** O que ficou fora da lista e precisa aparecer na tela e no arquivo */
  avisos: string[];
  /** Produtos vendidos sem custo no estoque (o aviso só aparece com a coluna do custo) */
  semCusto?: number;
}

const cent = (v: number) => Math.round(v * 100);
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
/** Um lado de dinheiro com sinal: zero sem o menos */
const comSinal = (v: number, s: 1 | -1) => (v === 0 ? 0 : v * s);

function lerPeriodoDaFonte({ sp, agora, periodoPadrao }: PedidoFonte): Periodo {
  const semPeriodo = !sp.mes && !sp.de && !sp.ate && !sp.periodo;
  return lerPeriodo(semPeriodo && periodoPadrao === "ano" ? { ...sp, periodo: "ano" } : sp, agora, { permitirTodos: true });
}

/* ───────── Vendas ───────── */

/** As vendas do período com o detalhe (também a Relação detalhada das vendas) */
export async function vendasComDetalhe(empresaId: string, periodo: Periodo, agora: Date) {
  const dias = diasDaBusca(periodo.dias, agora);
  const vendas = (await vendasDaEmpresa(empresaId, dias, agora)).sort((a, b) => a.dia.localeCompare(b.dia) || a.cliente.localeCompare(b.cliente, "pt-BR") || a.contaId.localeCompare(b.contaId));
  return { vendas, detalhes: await detalhesDasVendas(empresaId, vendas) };
}

function camposDaVenda(v: Venda, d: DetalheVenda | undefined): Pick<Registro, "v" | "ids" | "href"> {
  return {
    href: v.href ?? null,
    v: {
      dia: v.dia, venda: v.origem && v.origem !== "Lançamento" ? v.origem : v.descricao || "Lançamento", nota: d?.nota, notaSituacao: d?.notaSituacao,
      cliente: v.cliente, cidade: d?.cidade, vendedor: v.vendedor, negociacao: d?.negociacao ?? "Avulsa", situacao: ROTULO_SITUACAO[situacaoDaVenda(v.situacao ?? SITUACAO_ZERO)],
    },
    ids: { venda: v.contaId, cliente: v.clienteId, vendedor: v.vendedorId },
  };
}
const valoresDaSituacao = (s: NonNullable<Venda["situacao"]>) => ({
  recebido: s.recebido, aberto: s.aberto, vencer: (cent(s.aberto) - cent(s.vencido)) / 100, vencido: s.vencido, perda: s.perda, diasAtraso: s.diasAtraso ?? 0, parcelasAtraso: s.parcelasAtraso ?? 0,
});

async function fonteVendas(p: PedidoFonte): Promise<RegistrosDaFonte> {
  const periodo = lerPeriodoDaFonte(p);
  const { vendas, detalhes } = await vendasComDetalhe(p.empresaId, periodo, p.agora);
  return {
    periodo: periodoTela(periodo), avisos: [],
    registros: vendas.map((v) => {
      const d = detalhes.get(v.contaId), b = camposDaVenda(v, d);
      return { chave: v.contaId, ...b, v: { ...b.v, liquido: v.valor, desconto: d?.desconto ?? 0, bruto: (cent(v.valor) + cent(d?.desconto ?? 0)) / 100, ...valoresDaSituacao(v.situacao ?? SITUACAO_ZERO) } };
    }),
  };
}

async function fonteItensVenda(p: PedidoFonte): Promise<RegistrosDaFonte> {
  const periodo = lerPeriodoDaFonte(p);
  const { vendas, detalhes } = await vendasComDetalhe(p.empresaId, periodo, p.agora);
  const itens = await itensDasVendas(p.empresaId, vendas);
  const produtos = [...new Set([...itens.values()].flat().map((i) => i.produtoId).filter((x): x is string => !!x))];
  const custos = usuarioVeCustoDeCompra(p.quem) ? await custosMedios(p.empresaId, produtos) : new Map<string, number>();
  const registros: Registro[] = [];
  let semItens = 0, semItensValor = 0;
  const semCusto = new Set<string>();
  for (const v of vendas) {
    const doDocumento = itens.get(v.contaId) ?? [];
    if (!doDocumento.length) { semItens += 1; semItensValor += cent(v.valor); continue; }
    const d = detalhes.get(v.contaId), b = camposDaVenda(v, d);
    const descontos = repartirCompra(cent(d?.desconto ?? 0), doDocumento.map((i) => cent(i.valorTotal)));
    itensDaVenda(v, doDocumento).forEach((i, k) => {
      const custoMedio = i.produtoId ? custos.get(i.produtoId) : undefined;
      if (i.tipo === "produto" && custoMedio === undefined) semCusto.add(i.chave);
      registros.push({
        chave: `${v.contaId}|${k}`, href: b.href, ids: { ...b.ids, item: i.chave },
        v: {
          ...b.v, tipo: i.tipo === "produto" ? "Produto" : "Serviço", item: i.nome, quantidade: i.quantidade,
          liquido: i.valor, desconto: descontos[k] / 100, bruto: (cent(i.valor) + descontos[k]) / 100, ...valoresDaSituacao({ ...i.situacao }),
          ...(custoMedio !== undefined && { custo: totalDaConta(i.quantidade, custoMedio), comCusto: i.quantidade }),
        },
      });
    });
  }
  return {
    periodo: periodoTela(periodo), registros, semCusto: semCusto.size,
    avisos: semItens ? [`${semItens} ${semItens === 1 ? "venda sem itens fica" : "vendas sem itens ficam"} fora: ${brl(semItensValor / 100)}.`] : [],
  };
}

/* ───────── Compras ───────── */

async function fonteCompras(p: PedidoFonte): Promise<RegistrosDaFonte> {
  const periodo = lerPeriodoDaFonte(p);
  const notas = await notasDeCompra(p.empresaId, periodo);
  return {
    periodo: periodoTela(periodo), avisos: [],
    registros: notas.sort((a, b) => a.dia.localeCompare(b.dia) || a.numero.localeCompare(b.numero)).map((n) => ({
      chave: n.notaId, href: hrefDaCompra(n), ids: { nota: n.notaId, fornecedor: n.fornecedorId },
      v: { dia: n.dia, nota: n.numero, fornecedor: n.fornecedor, categoria: n.categoria, liquido: n.valor },
    })),
  };
}
async function fonteItensCompra(p: PedidoFonte): Promise<RegistrosDaFonte> {
  const periodo = lerPeriodoDaFonte(p);
  const notas = await notasDeCompra(p.empresaId, periodo);
  const semItens = notas.filter((n) => !n.itens.length);
  return {
    periodo: periodoTela(periodo),
    registros: notas.sort((a, b) => a.dia.localeCompare(b.dia) || a.numero.localeCompare(b.numero)).flatMap((n) => itensDaNota(n).map((i, k): Registro => ({
      chave: `${n.notaId}|${i.numeroItem}|${k}`, href: hrefDaCompra(n), ids: { nota: n.notaId, fornecedor: n.fornecedorId, item: i.chave },
      v: {
        dia: n.dia, nota: n.numero, fornecedor: n.fornecedor, categoria: n.categoria, item: i.nome, unidade: i.unidade, quantidade: i.quantidade,
        bruto: i.bruto, desconto: i.desconto, acrescimo: i.acrescimo, liquido: i.valor,
      },
    }))),
    avisos: semItens.length ? [`${semItens.length} ${semItens.length === 1 ? "compra sem itens fica" : "compras sem itens ficam"} fora: ${brl(semItens.reduce((s, n) => s + cent(n.valor), 0) / 100)}.`] : [],
  };
}

/* ───────── Lançamentos (as parcelas da Relação de contas) ───────── */

/** A parcela em partes, uma por categoria e centro do rateio; a soma das partes é a parcela, em centavos */
function partesDaParcela(l: ParcelaRelacao): { categoria: string | null; centro: string | null; aberto: number; baixado: number; perda: number }[] {
  if (!temRateio(l.rateio)) return [{ categoria: l.categorias?.[0] ?? null, centro: l.centros?.[0] ?? null, aberto: l.aberto, baixado: l.baixado, perda: l.perda }];
  const partes = new Map<string, { categoria: string | null; centro: string | null; aberto: number; baixado: number; perda: number }>();
  for (const k of ["aberto", "baixado", "perda"] as const) {
    if (!(l[k] > 0)) continue;
    for (const m of dividirPeloRateio({ tipo: "ENTRADA", dia: "", valor: l[k] / 100, categoriaId: null }, l.rateio)) {
      const chave = `${m.categoriaId ?? ""}|${m.centroCustoId ?? ""}`;
      const x = partes.get(chave) ?? { categoria: m.categoriaId ?? null, centro: m.centroCustoId ?? null, aberto: 0, baixado: 0, perda: 0 };
      x[k] += cent(Number(m.valor));
      partes.set(chave, x);
    }
  }
  return [...partes.values()];
}

async function fonteLancamentos(p: PedidoFonte): Promise<RegistrosDaFonte> {
  const periodo = lerPeriodoDaFonte(p);
  const hoje = hojeBR(p.agora);
  const lados = ladosPermitidos(p.quem), semFolha = semFolhaPara(p.quem);
  const { de, ate } = diasDaBusca(periodo.dias, p.agora);
  const [parcelas, categorias, centros, contas] = await Promise.all([
    p.base === "baixa" ? parcelasDaRelacao(p.empresaId, { mes: hoje.slice(0, 7), dias: { de, ate }, filtro: "baixa", lados }, p.agora, semFolha)
      : parcelasPorData(p.empresaId, { dias: periodo.dias, filtro: p.base, lados, semFolha }),
    prisma.categoriaFinanceira.findMany({ where: { empresaId: p.empresaId }, select: { id: true, nome: true } }),
    prisma.centroCusto.findMany({ where: { empresaId: p.empresaId }, select: { id: true, nome: true } }),
    prisma.contaBancaria.findMany({ where: { empresaId: p.empresaId }, select: { id: true, nome: true } }),
  ]);
  const nome = (l: { id: string; nome: string }[]) => { const m = new Map(l.map((x) => [x.id, x.nome])); return (id: string | null | undefined) => (id ? m.get(id) ?? null : null); };
  const [daCategoria, doCentro, daConta] = [nome(categorias), nome(centros), nome(contas)];
  const registros: Registro[] = [];
  for (const l of parcelas) {
    const s = l.lado === "pagar" ? -1 : 1, vencida = !!l.vencimento && l.vencimento < hoje && !l.previsto;
    partesDaParcela(l).forEach((x, k) => {
      const total = x.aberto + x.baixado + x.perda;
      if (!total) return;
      const r = (v: number) => comSinal(v / 100, s);
      registros.push({
        chave: `${l.lado}|${l.id}|${k}`, href: l.href || null,
        ids: { lancamento: `${l.lado}|${l.id.split("|")[0]}`, pessoa: l.pessoa, categoria: x.categoria, centro: x.centro, conta: l.conta, lado: l.lado },
        v: {
          dia: l.data || null, vencimento: l.vencimento, lancamento: l.id, lado: l.lado === "pagar" ? "A pagar" : "A receber", descricao: l.descricao, pessoa: l.nome === "—" ? null : l.nome,
          origem: ROTULO_ORIGEM_EXTRATO[(l.origem ?? "MANUAL") as OrigemLancamento] ?? ROTULO_ORIGEM_EXTRATO.MANUAL,
          categoria: daCategoria(x.categoria), centro: doCentro(x.centro), conta: daConta(l.conta),
          aberto: r(x.aberto), vencido: r(vencida ? x.aberto : 0), venceHoje: r(l.vencimento === hoje ? x.aberto : 0), vencer: r(vencida || l.vencimento === hoje ? 0 : x.aberto),
          baixado: r(x.baixado), perda: r(x.perda), total: r(total),
          receitas: s === 1 ? total / 100 : 0, despesas: s === -1 ? total / 100 : 0,
        },
      });
    });
  }
  registros.sort((a, b) => String(a.v.dia ?? "9999").localeCompare(String(b.v.dia ?? "9999")));
  return { periodo: periodoTela(periodo), registros, avisos: [] };
}

/* ───────── Caixa (o Extrato) ───────── */

async function fonteCaixa(p: PedidoFonte): Promise<RegistrosDaFonte> {
  const { mes, de, ate, periodo, ref } = p.sp;
  const [e, categorias, centros] = await Promise.all([
    extratoDaEmpresa(p.empresaId, { mes, de, ate, periodo, ref }, p.agora, prisma, { semFolha: semFolhaPara(p.quem) }),
    prisma.categoriaFinanceira.findMany({ where: { empresaId: p.empresaId }, select: { id: true, nome: true, cor: true, ativo: true } }),
    prisma.centroCusto.findMany({ where: { empresaId: p.empresaId }, select: { id: true, nome: true } }),
  ]);
  const conta = new Map(e.contas.map((c) => [c.id, c.nome])), centro = new Map(centros.map((c) => [c.id, c.nome])), categoria = new Map(categorias.map((c) => [c.id, c.nome]));
  const contas = e.linhas.map((l) => contaDaLinha(l));
  const rateios = await rateiosPorConta(p.empresaId, contas.filter((c) => !!c), prisma);
  return {
    periodo: periodoTela(e.periodo), avisos: [`Saldo antes do período: ${brl(e.saldoAnterior)}.`],
    // Uma parte por categoria e centro do rateio, como na DRE: a categoria soma só o que é dela (juntarCaixa refaz a linha)
    registros: e.linhas.flatMap((l, i) => {
      const c = contas[i], r = c && rateios.get(`${c.lista}:${c.id}`);
      const partes = temRateio(r) && l.valor > 0
        ? dividirPeloRateio({ tipo: l.tipo, dia: l.dia, valor: l.valor, categoriaId: l.categoriaId }, r).map((m) => ({ valor: Number(m.valor), categoria: categoria.get(m.categoriaId ?? "") ?? null, centro: centro.get(m.centroCustoId ?? "") ?? null }))
        : [{ valor: l.valor, categoria: categoriasDaLinha(l, categorias) || null, centro: centrosDaLinha(l, (id) => centro.get(id)) || null }];
      return partes.map((x, k): Registro => ({
        chave: k ? `${l.id}|${k}` : l.id, href: l.href || null, ids: { conta: l.contaBancariaId, lancamento: l.id },
        v: {
          dia: l.dia, situacao: ROTULO_SITUACAO_EXTRATO[l.situacao], tipo: l.origem === "SALDO_INICIAL" ? "Saldo inicial" : ROTULO_TIPO_EXTRATO[tipoDaLinha(l)],
          descricao: l.descricao, pessoa: pessoaDaLinha(l) || null, categoria: x.categoria, centro: x.centro,
          conta: l.contaBancariaId ? conta.get(l.contaBancariaId) ?? null : null,
          entradas: l.tipo === "ENTRADA" ? x.valor : 0, saidas: l.tipo === "SAIDA" ? x.valor : 0, valor: comSinal(x.valor, l.tipo === "SAIDA" ? -1 : 1), saldo: l.saldo,
        },
      }));
    }),
  };
}

const BUSCAS: Record<Fonte, (p: PedidoFonte) => Promise<RegistrosDaFonte>> = {
  vendas: fonteVendas, "itens-venda": fonteItensVenda, compras: fonteCompras, "itens-compra": fonteItensCompra, lancamentos: fonteLancamentos, caixa: fonteCaixa,
};
export const registrosDaFonte = (fonte: Fonte, p: PedidoFonte): Promise<RegistrosDaFonte> => BUSCAS[fonte](p);
