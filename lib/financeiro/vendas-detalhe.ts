/**
 * Relação de vendas, Serviços prestados e Produtos vendidos (Relatórios › Vendas; referência do Conta Azul, 22/12).
 *
 * As vendas são as MESMAS das Vendas por cliente e por vendedor (vendas-relatorios.ts): as contas a receber pela
 * competência, com o valor bruto da nota (a conta + as retenções do cliente), o mesmo total da receita na DRE.
 *
 *  - Situação de cada venda (a mesma conta das listas e da Relação de contas a receber/pagar): o recebido (as baixas,
 *    com juros e multa, menos desconto e tarifa), o em aberto (o saldo das parcelas), o vencido (o em aberto das
 *    parcelas que venceram antes de hoje) e a perda. A conta parcelada soma as parcelas; a renegociada, a conta nova.
 *  - Itens: os da fatura; sem fatura, os do orçamento ou do contrato que gerou a conta. O valor da venda se reparte
 *    pelos itens na proporção do valor de cada um, em centavos exatos (a soma dos itens é a venda); a situação também.
 *    A venda sem itens (o lançamento avulso, a parcela da obra) aparece à parte, para o total bater.
 * Regras puras; o servidor em vendas-relatorios-server.ts.
 */
import { compararTexto } from "@/lib/ordem-texto";
import { rotuloMesMargem } from "@/lib/financeiro/margem";
import { dataBr, type Venda } from "@/lib/financeiro/vendas-relatorios";
import type { RelatorioTabela } from "@/lib/relatorios/tabela";

export const TITULO_RELACAO_VENDAS = "Relação de vendas";
export const SUB_RELACAO_VENDAS = "Cada venda do período com a nota fiscal, a negociação, os valores e a situação.";
/** A nota, a negociação e o desconto de uma venda (lib/financeiro/vendas-notas-server) */
export interface DetalheDaVenda { nota: string | null; notaSituacao: string | null; negociacao: string; desconto: number }
export const URL_RELACAO_VENDAS = "/financeiro/relatorios/vendas-relacao";
export const API_RELACAO_VENDAS = "/api/financeiro/relatorios/vendas-relacao";

export const TIPOS_ITEM = ["servico", "produto"] as const;
export type TipoItem = (typeof TIPOS_ITEM)[number];
export const tipoItemDaUrl = (v: string | null | undefined): TipoItem => (v === "produto" ? "produto" : "servico");
export const TITULO_ITENS: Record<TipoItem, string> = { servico: "Serviços prestados", produto: "Produtos vendidos" };
export const SUB_ITENS: Record<TipoItem, string> = {
  servico: "Cada serviço vendido no período: a quantidade, o valor e a situação financeira.",
  produto: "Cada produto vendido no período: a quantidade, o valor e a situação financeira.",
};
export const URL_ITENS_VENDIDOS = "/financeiro/relatorios/vendas-itens";
export const API_ITENS_VENDIDOS = "/api/financeiro/relatorios/vendas-itens";
export const AJUDA_SITUACAO =
  "Recebido: as baixas, com juros e multa, menos desconto e tarifa. Em aberto: o que falta receber. Vencido: a parte do em aberto que venceu antes de hoje, sem a previsão de contrato ainda não cobrada. A conta parcelada soma as parcelas.";
export const AJUDA_ITENS =
  "Os itens da fatura; sem fatura, os do orçamento ou do contrato. O valor da venda se reparte pelos itens na proporção de cada um, então a soma dos itens é o valor vendido.";

export const SITUACOES_VENDA = ["recebida", "aberto", "vencida", "perda"] as const;
export type SituacaoVenda = (typeof SITUACOES_VENDA)[number];
export const ROTULO_SITUACAO: Record<SituacaoVenda, string> = { recebida: "Recebida", aberto: "Em aberto", vencida: "Vencida", perda: "Perda" };
export const situacaoDaUrl = (v: string | null | undefined): SituacaoVenda | null =>
  (SITUACOES_VENDA as readonly string[]).includes(v ?? "") ? (v as SituacaoVenda) : null;

/** A situação financeira de uma venda (reais) */
export interface ValoresSituacao {
  recebido: number; aberto: number; vencido: number; perda: number;
  /** A soma dos dias de atraso das parcelas vencidas em aberto, e quantas são (a média sai das duas) */
  diasAtraso?: number; parcelasAtraso?: number;
}
export const SITUACAO_ZERO: ValoresSituacao = { recebido: 0, aberto: 0, vencido: 0, perda: 0 };

/** Vencida (algo vencido), em aberto (falta receber), perda (dada como perdida) ou recebida */
export function situacaoDaVenda(s: ValoresSituacao): SituacaoVenda {
  if (s.vencido > 0) return "vencida";
  if (s.aberto > 0) return "aberto";
  if (s.perda > 0) return "perda";
  return "recebida";
}

const cent = (v: number) => Math.round(v * 100);
/**
 * A quantidade, em milionésimos, como o montador (lib/relatorios/montador.ts): o orçamento cobrado em três contas
 * leva 0,333333 do serviço em cada uma. Com duas casas por conta, um serviço somava 0,99.
 */
const milionesimos = (v: number) => Math.round(v * 1_000_000);
const milesimos = (q: number) => Math.round(q / 1000) / 1000;
const noPeriodo = (dia: string, dias: { de: string | null; ate: string | null } | null) =>
  !dias || ((!dias.de || dia >= dias.de) && (!dias.ate || dia <= dias.ate));
const sit = (v: Venda): ValoresSituacao => v.situacao ?? SITUACAO_ZERO;

/* ── Relação de vendas ── */

export interface LinhaRelacaoVenda {
  contaId: string;
  dia: string;
  descricao: string;
  origem: string;
  cliente: string;
  vendedor: string;
  nota: string;
  notaSituacao: string;
  negociacao: string;
  /** O valor antes do desconto do documento */
  bruto: number;
  desconto: number;
  valor: number;
  recebido: number;
  aberto: number;
  vencido: number;
  situacao: SituacaoVenda;
  href: string;
}

export interface TotaisVendas { vendas: number; bruto: number; desconto: number; valor: number; recebido: number; aberto: number; vencido: number }

/** Os meses do período (AAAA-MM) */
export function mesesEntre(de: string, ate: string): string[] {
  const saida: string[] = [];
  let [a, m] = [Number(de.slice(0, 4)), Number(de.slice(5, 7))];
  const fim = ate.slice(0, 7);
  for (let i = 0; i < 240; i++) {
    const mes = `${a}-${String(m).padStart(2, "0")}`;
    saida.push(mes);
    if (mes >= fim) break;
    m += 1; if (m > 12) { m = 1; a += 1; }
  }
  return saida;
}

export function relacaoVendas(
  vendas: readonly Venda[], dias: { de: string; ate: string },
  filtro: { situacao?: SituacaoVenda | null; vendedor?: string | null } = {},
  detalhes: ReadonlyMap<string, DetalheDaVenda> = new Map(),
) {
  const doPeriodo = vendas.filter((v) => noPeriodo(v.dia, dias));
  // Os cartões por situação contam antes do filtro de situação (são o próprio filtro)
  const doVendedor = doPeriodo.filter((v) => !filtro.vendedor || (filtro.vendedor === "sem" ? !v.vendedorId : v.vendedorId === filtro.vendedor));
  const porSituacao = Object.fromEntries(SITUACOES_VENDA.map((s) => [s, { vendas: 0, valor: 0 }])) as Record<SituacaoVenda, { vendas: number; valor: number }>;
  for (const v of doVendedor) { const s = porSituacao[situacaoDaVenda(sit(v))]; s.vendas += 1; s.valor += cent(v.valor); }
  for (const s of SITUACOES_VENDA) porSituacao[s].valor /= 100;

  const filtradas = doVendedor.filter((v) => !filtro.situacao || situacaoDaVenda(sit(v)) === filtro.situacao)
    .sort((a, b) => a.dia.localeCompare(b.dia) || compararTexto(a.cliente, b.cliente) || a.contaId.localeCompare(b.contaId));
  const t = { vendas: 0, desconto: 0, valor: 0, recebido: 0, aberto: 0, vencido: 0 };
  const linhas: LinhaRelacaoVenda[] = filtradas.map((v) => {
    const s = sit(v), d = detalhes.get(v.contaId), desconto = cent(d?.desconto ?? 0);
    t.desconto += desconto;
    t.vendas += 1; t.valor += cent(v.valor); t.recebido += cent(s.recebido); t.aberto += cent(s.aberto); t.vencido += cent(s.vencido);
    return {
      contaId: v.contaId, dia: v.dia, descricao: v.descricao ?? "", origem: v.origem ?? "Lançamento", cliente: v.cliente,
      vendedor: v.vendedor ?? "Sem vendedor", nota: d?.nota ?? "", notaSituacao: d?.notaSituacao ?? "", negociacao: d?.negociacao ?? "Avulsa",
      bruto: (cent(v.valor) + desconto) / 100, desconto: desconto / 100, valor: v.valor, recebido: s.recebido, aberto: s.aberto, vencido: s.vencido,
      situacao: situacaoDaVenda(s), href: v.href ?? "",
    };
  });
  const porMes = new Map<string, { vendas: number; valor: number }>();
  for (const l of linhas) {
    const m = porMes.get(l.dia.slice(0, 7)) ?? { vendas: 0, valor: 0 };
    m.vendas += 1; m.valor += cent(l.valor);
    porMes.set(l.dia.slice(0, 7), m);
  }
  const meses = mesesEntre(dias.de, dias.ate).map((mes) => ({
    mes, rotulo: rotuloMesMargem(mes), vendas: porMes.get(mes)?.vendas ?? 0, valor: (porMes.get(mes)?.valor ?? 0) / 100,
  }));
  const total: TotaisVendas = { vendas: t.vendas, bruto: (t.valor + t.desconto) / 100, desconto: t.desconto / 100, valor: t.valor / 100, recebido: t.recebido / 100, aberto: t.aberto / 100, vencido: t.vencido / 100 };
  return { linhas, total, meses, porSituacao };
}

/* ── Itens: serviços prestados e produtos vendidos ── */

/** Um item como está na fatura, no orçamento ou no contrato */
export interface ItemBruto {
  tipo: TipoItem;
  /** O serviço ou o produto do cadastro; sem ele, a descrição ("d:…") */
  chave: string;
  nome: string;
  quantidade: number;
  /** O valor do item no documento (só para a proporção) */
  valorTotal: number;
  /** O desconto do item e o que o cliente paga por ele (desconto-itens.ts); sem eles, o desconto é na proporção de todos */
  desconto?: number;
  liquido?: number;
  /** O produto do cadastro (o custo médio) */
  produtoId?: string;
  /** De onde o produto saiu do estoque: a fatura, o orçamento ou a OS */
  saiuPor?: { medicaoId?: string | null; orcamentoId?: string | null; ordemServicoId?: string | null };
}

export interface ItemVendido extends ItemBruto {
  contaId: string;
  clienteId: string;
  /** A parte da venda que é deste item */
  valor: number;
  situacao: ValoresSituacao;
}

/** Reparte `total` (centavos) na proporção de `pesos`, com a sobra dos centavos para os maiores restos */
export function repartir(total: number, pesos: readonly number[]): number[] {
  const soma = pesos.reduce((s, p) => s + Math.max(0, p), 0);
  if (!pesos.length) return [];
  if (soma <= 0) {
    // Sem valor nos itens: em partes iguais
    return repartir(total, pesos.map(() => 1));
  }
  const exatos = pesos.map((p) => (total * Math.max(0, p)) / soma);
  const base = exatos.map((x) => Math.floor(x));
  let falta = total - base.reduce((s, x) => s + x, 0);
  const ordem = exatos.map((x, i) => ({ i, r: x - Math.floor(x) })).sort((a, b) => b.r - a.r || a.i - b.i);
  for (let k = 0; falta > 0 && k < ordem.length; k++, falta--) base[ordem[k].i] += 1;
  return base;
}

/**
 * A quantidade de um item na fatura cobrada em mais de uma conta (vários contratos juntos): cada conta leva a parte
 * dela, pelo valor, e a soma das contas é a quantidade da fatura, sem sobra de centésimo.
 */
export function quantidadeDaConta(quantidade: number, contas: readonly { id: string; valor: number }[], contaId: string): number {
  const k = contas.findIndex((c) => c.id === contaId);
  return k < 0 ? quantidade : repartir(cent(quantidade), contas.map((c) => cent(c.valor)))[k] / 100;
}

/** Os itens de uma venda com a parte do valor e da situação de cada um (a soma é a venda) */
export function itensDaVenda(v: Venda, itens: readonly ItemBruto[]): ItemVendido[] {
  if (!itens.length) return [];
  // Pelo líquido de cada um: o desconto só dos produtos não tira valor dos serviços
  const pesos = itens.map((i) => cent(i.liquido ?? i.valorTotal));
  const s = sit(v);
  const valores = repartir(cent(v.valor), pesos);
  const rec = repartir(cent(s.recebido), pesos), abe = repartir(cent(s.aberto), pesos);
  const ven = repartir(cent(s.vencido), pesos), per = repartir(cent(s.perda), pesos);
  return itens.map((i, k) => ({
    ...i, contaId: v.contaId, clienteId: v.clienteId, valor: valores[k] / 100,
    situacao: { recebido: rec[k] / 100, aberto: abe[k] / 100, vencido: ven[k] / 100, perda: per[k] / 100 },
  }));
}

/** O desconto da venda, em centavos, nos itens a que ele pertence; sem o desconto por item, na proporção do valor */
export function descontosDaVenda(desconto: number, itens: readonly ItemBruto[]): number[] {
  const deles = itens.map((i) => cent(i.desconto ?? 0));
  return repartir(cent(desconto), deles.some((d) => d > 0) ? deles : itens.map((i) => cent(i.valorTotal)));
}

export interface LinhaItemVendido {
  chave: string;
  nome: string;
  quantidade: number;
  vendas: number;
  clientes: number;
  valor: number;
  percentual: number;
  recebido: number;
  aberto: number;
  vencido: number;
}

/**
 * Os serviços (ou os produtos) vendidos no período, os de maior valor primeiro. `semItens`: as vendas sem itens (o
 * lançamento avulso); `outroTipo`: o valor que foi para o outro tipo. Os três somam o valor vendido.
 */
export function itensVendidos(
  vendas: readonly Venda[], itensPorConta: ReadonlyMap<string, readonly ItemBruto[]>, tipo: TipoItem, dias: { de: string; ate: string },
) {
  const g = new Map<string, { nome: string; q: number; contas: Set<string>; clientes: Set<string>; v: number; r: number; a: number; ve: number }>();
  let vendido = 0, doTipo = 0, outro = 0, semItensV = 0, semItensQ = 0, rec = 0, abe = 0, ven = 0, q = 0;
  const contas = new Set<string>(), clientes = new Set<string>();
  for (const v of vendas) {
    if (!noPeriodo(v.dia, dias)) continue;
    vendido += cent(v.valor);
    const itens = itensDaVenda(v, itensPorConta.get(v.contaId) ?? []);
    if (!itens.length) { semItensV += cent(v.valor); semItensQ += 1; continue; }
    for (const i of itens) {
      if (i.tipo !== tipo) { outro += cent(i.valor); continue; }
      const l = g.get(i.chave) ?? { nome: i.nome, q: 0, contas: new Set<string>(), clientes: new Set<string>(), v: 0, r: 0, a: 0, ve: 0 };
      l.q += milionesimos(i.quantidade); l.contas.add(v.contaId); l.clientes.add(v.clienteId);
      l.v += cent(i.valor); l.r += cent(i.situacao.recebido); l.a += cent(i.situacao.aberto); l.ve += cent(i.situacao.vencido);
      g.set(i.chave, l);
      doTipo += cent(i.valor); rec += cent(i.situacao.recebido); abe += cent(i.situacao.aberto); ven += cent(i.situacao.vencido);
      q += milionesimos(i.quantidade);
      contas.add(v.contaId); clientes.add(v.clienteId);
    }
  }
  const linhas: LinhaItemVendido[] = [...g.entries()]
    .map(([chave, l]) => ({
      chave, nome: l.nome, quantidade: milesimos(l.q), vendas: l.contas.size, clientes: l.clientes.size, valor: l.v / 100,
      percentual: doTipo ? Math.round((l.v / doTipo) * 1000) / 10 : 0, recebido: l.r / 100, aberto: l.a / 100, vencido: l.ve / 100,
    }))
    .sort((a, b) => b.valor - a.valor || compararTexto(a.nome, b.nome));
  return {
    linhas,
    total: { itens: linhas.length, quantidade: milesimos(q), vendas: contas.size, clientes: clientes.size, valor: doTipo / 100, recebido: rec / 100, aberto: abe / 100, vencido: ven / 100 },
    vendido: vendido / 100, outroTipo: outro / 100, semItens: { vendas: semItensQ, valor: semItensV / 100 },
  };
}

/* ── Endereços ── */

export interface ParamsDetalhe { tipo?: string | null; situacao?: string | null; vendedor?: string | null; pagina?: string | null; mes?: string | null; de?: string | null; ate?: string | null; periodo?: string | null; ref?: string | null }

function href(base: string, api: string, p: ParamsDetalhe, formato?: string) {
  const q = new URLSearchParams();
  if (formato) q.set("formato", formato);
  for (const k of ["tipo", "situacao", "vendedor", "mes", "de", "ate", "periodo", "ref"] as const) { const v = p[k]; if (v) q.set(k, v); }
  if (!formato && p.pagina && p.pagina !== "1") q.set("pagina", p.pagina);
  const s = q.toString();
  return `${formato ? api : base}${s ? `?${s}` : ""}`;
}
export const hrefRelacaoVendas = (p: ParamsDetalhe = {}, formato?: string) => href(URL_RELACAO_VENDAS, API_RELACAO_VENDAS, p, formato);
export const hrefItensVendidos = (p: ParamsDetalhe = {}, formato?: string) => href(URL_ITENS_VENDIDOS, API_ITENS_VENDIDOS, p, formato);

/* ── O Exportar ── */

export function tabelaRelacaoVendas(r: ReturnType<typeof relacaoVendas>, o: { rotuloPeriodo: string; filtros: string[]; arquivo: string }): RelatorioTabela {
  return {
    titulo: TITULO_RELACAO_VENDAS,
    filtros: [`Competência: ${o.rotuloPeriodo}`, ...o.filtros],
    secoes: [
      {
        titulo: "Vendas",
        colunas: [
          { titulo: "Cliente", largura: 26 }, { titulo: "Data", largura: 10 }, { titulo: "Venda", largura: 30 }, { titulo: "Origem", largura: 14 },
          { titulo: "Nota fiscal", largura: 12 }, { titulo: "Situação da nota", largura: 13 }, { titulo: "Negociação", largura: 13 },
          { titulo: "Vendedor", largura: 16 }, { titulo: "Valor bruto", tipo: "valor" }, { titulo: "Desconto", tipo: "valor" }, { titulo: "Valor líquido", tipo: "valor" }, { titulo: "Recebido", tipo: "valor" },
          { titulo: "Em aberto", tipo: "valor" }, { titulo: "Vencido", tipo: "valor" }, { titulo: "Situação", largura: 10 },
        ],
        linhas: [
          ...r.linhas.map((l) => ({ celulas: [l.cliente, dataBr(l.dia), l.descricao, l.origem, l.nota, l.notaSituacao, l.negociacao, l.vendedor, l.bruto, l.desconto, l.valor, l.recebido, l.aberto, l.vencido, ROTULO_SITUACAO[l.situacao]] })),
          ...(r.linhas.length ? [{ celulas: [`Total (${r.total.vendas} ${r.total.vendas === 1 ? "venda" : "vendas"})`, null, null, null, null, null, null, null, r.total.bruto, r.total.desconto, r.total.valor, r.total.recebido, r.total.aberto, r.total.vencido, null], estilo: "total" as const }] : []),
        ],
        vazio: "Nenhuma venda no período.",
      },
      {
        titulo: "Total por mês",
        colunas: [{ titulo: "Mês", largura: 14 }, { titulo: "Vendas", tipo: "numero" }, { titulo: "Valor vendido", tipo: "valor" }],
        linhas: [
          ...r.meses.map((m) => ({ celulas: [m.rotulo, m.vendas, m.valor] })),
          { celulas: ["Total", r.total.vendas, r.total.valor], estilo: "total" as const },
        ],
      },
    ],
    arquivo: o.arquivo,
  };
}

export function tabelaItensVendidos(r: ReturnType<typeof itensVendidos>, tipo: TipoItem, o: { rotuloPeriodo: string; arquivo: string }): RelatorioTabela {
  const rotulo = tipo === "servico" ? "Serviço" : "Produto";
  return {
    titulo: TITULO_ITENS[tipo],
    filtros: [`Competência: ${o.rotuloPeriodo}`],
    secoes: [
      {
        titulo: TITULO_ITENS[tipo],
        colunas: [
          { titulo: rotulo, largura: 32 }, { titulo: "Quantidade", tipo: "numero" }, { titulo: "Vendas", tipo: "numero" },
          { titulo: "Clientes", tipo: "numero" }, { titulo: "Valor", tipo: "valor" }, { titulo: "% do total", tipo: "percentual" },
          { titulo: "Recebido", tipo: "valor" }, { titulo: "Em aberto", tipo: "valor" }, { titulo: "Vencido", tipo: "valor" },
        ],
        linhas: [
          ...r.linhas.map((l) => ({ celulas: [l.nome, l.quantidade, l.vendas, l.clientes, l.valor, l.percentual, l.recebido, l.aberto, l.vencido] })),
          ...(r.linhas.length ? [{ celulas: ["Total", r.total.quantidade, r.total.vendas, r.total.clientes, r.total.valor, 100, r.total.recebido, r.total.aberto, r.total.vencido], estilo: "total" as const }] : []),
        ],
        vazio: tipo === "servico" ? "Nenhum serviço vendido no período." : "Nenhum produto vendido no período.",
      },
      {
        titulo: "Conferência com o valor vendido",
        colunas: [{ titulo: "Parte", largura: 34 }, { titulo: "Valor", tipo: "valor" }],
        linhas: [
          { celulas: [TITULO_ITENS[tipo], r.total.valor] },
          { celulas: [tipo === "servico" ? "Produtos vendidos" : "Serviços prestados", r.outroTipo] },
          { celulas: [`Vendas sem itens (${r.semItens.vendas})`, r.semItens.valor] },
          { celulas: ["Valor vendido no período", r.vendido], estilo: "total" as const },
        ],
      },
    ],
    arquivo: o.arquivo,
  };
}
