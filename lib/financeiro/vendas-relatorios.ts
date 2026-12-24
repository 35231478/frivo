/**
 * Vendas por cliente e Vendas por vendedor (Relatórios › Vendas; Frente E, itens 7 e 10).
 *
 * Cada venda é uma conta a receber pela competência, a mesma receita da DRE e da Margem (competenciaDaEmpresa): fora a
 * cancelada, a excluída e a renegociação; o lançamento parcelado conta uma vez, pelo lançamento. O valor é o bruto da
 * nota: a conta mais as retenções do cliente (ISS, IR, PIS, COFINS, CSLL e INSS retidos), como a Margem.
 * O vendedor é o da fatura; sem ele, o do orçamento; sem ele, o do contrato (COM-1). Sem nenhum, "Sem vendedor".
 *
 *  - Por cliente: o que cada cliente comprou no período, a parte de cada um e a parte acumulada (os maiores primeiro);
 *  - Sem comprar: a última compra de cada cliente ativo em todo o histórico e há quantos dias foi (quem está há mais
 *    tempo sem comprar primeiro; quem nunca comprou, no fim);
 *  - Por vendedor: o que cada vendedor vendeu no período, quantas vendas, para quantos clientes e o ticket médio.
 * Regras puras; o servidor em vendas-relatorios-server.ts.
 */
import { compararTexto } from "@/lib/ordem-texto";
import type { RelatorioTabela } from "@/lib/relatorios/tabela";
import type { ValoresSituacao } from "@/lib/financeiro/vendas-detalhe";

export const TITULO_VENDAS_CLIENTES = "Vendas por cliente";
export const SUB_VENDAS_CLIENTES = "Os maiores clientes do período e os que estão há mais tempo sem comprar.";
export const URL_VENDAS_CLIENTES = "/financeiro/relatorios/vendas-clientes";
export const API_VENDAS_CLIENTES = "/api/financeiro/relatorios/vendas-clientes";
export const TITULO_VENDAS_VENDEDORES = "Vendas por vendedor";
export const SUB_VENDAS_VENDEDORES = "O que cada vendedor vendeu no período: as vendas, os clientes e o ticket médio.";
export const URL_VENDAS_VENDEDORES = "/financeiro/relatorios/vendas-vendedores";
export const API_VENDAS_VENDEDORES = "/api/financeiro/relatorios/vendas-vendedores";
export const AJUDA_VENDAS =
  "Cada venda é uma receita pela competência, a mesma da DRE: fora as canceladas e a renegociação. O valor é o da nota, com as retenções do cliente. A conta parcelada conta uma vez.";
export const AJUDA_VENDEDOR =
  "O vendedor da fatura; sem ele, o do orçamento que a originou; sem ele, o do contrato. Ticket médio: o valor vendido dividido pelo número de vendas.";

export const VISOES_CLIENTES = ["maiores", "sem-comprar"] as const;
export type VisaoClientes = (typeof VISOES_CLIENTES)[number];
export const ROTULO_VISAO_CLIENTES: Record<VisaoClientes, string> = { maiores: "Maiores clientes", "sem-comprar": "Sem comprar há mais tempo" };
/** No celular, o rótulo curto (cabem os dois lado a lado) */
export const ROTULO_CURTO_VISAO_CLIENTES: Record<VisaoClientes, string> = { maiores: "Maiores", "sem-comprar": "Sem comprar" };
export const visaoClientesDaUrl = (v: string | null | undefined): VisaoClientes => (v === "sem-comprar" ? "sem-comprar" : "maiores");
/** "Sem comprar há mais de": as faixas do filtro (dias) */
export const FAIXAS_SEM_COMPRAR = [30, 60, 90, 180, 365] as const;
export const faixaSemComprarDaUrl = (v: string | null | undefined): number | null =>
  (FAIXAS_SEM_COMPRAR as readonly number[]).includes(Number(v)) ? Number(v) : null;

export interface Venda {
  contaId: string;
  clienteId: string;
  cliente: string;
  /** AAAA-MM-DD (a competência) */
  dia: string;
  /** O bruto da nota (a conta + as retenções) */
  valor: number;
  vendedorId: string | null;
  vendedor: string | null;
  /** A descrição da conta, a origem ("Fatura 12", "Orçamento ORC-3", "Contrato 7", "Lançamento") e a tela da conta */
  descricao?: string;
  origem?: string;
  href?: string;
  /** A situação financeira (vendas-detalhe.ts): recebido, em aberto, vencido e perda */
  situacao?: ValoresSituacao;
}

/** O recebido, o em aberto e o vencido somados de um grupo de vendas */
export interface SituacaoGrupo { recebido: number; aberto: number; vencido: number }

export interface LinhaClienteVendas extends SituacaoGrupo {
  clienteId: string;
  nome: string;
  posicao: number;
  vendas: number;
  valor: number;
  ticket: number;
  percentual: number;
  /** A parte acumulada até este cliente (os maiores primeiro) */
  acumulado: number;
  ultima: string;
}

export interface LinhaSemComprar {
  clienteId: string;
  nome: string;
  /** A última compra em todo o histórico (null = nunca comprou) */
  ultima: string | null;
  dias: number | null;
  vendas: number;
  valor: number;
}

export interface LinhaVendedor extends SituacaoGrupo {
  vendedorId: string | null;
  nome: string;
  vendas: number;
  clientes: number;
  valor: number;
  ticket: number;
  percentual: number;
}

const cent = (v: number) => Math.round(v * 100);
const um = (v: number) => Math.round(v * 10) / 10;
const DIA = 86_400_000;
const diasEntre = (de: string, ate: string) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / DIA);
const noPeriodo = (dia: string, dias: { de: string | null; ate: string | null } | null) =>
  !dias || ((!dias.de || dia >= dias.de) && (!dias.ate || dia <= dias.ate));

type Soma = { r: number; a: number; ve: number };
const somar = (t: Soma, x: Venda) => { t.r += cent(x.situacao?.recebido ?? 0); t.a += cent(x.situacao?.aberto ?? 0); t.ve += cent(x.situacao?.vencido ?? 0); };
const daSoma = (t: Soma): SituacaoGrupo => ({ recebido: t.r / 100, aberto: t.a / 100, vencido: t.ve / 100 });

/** Os maiores clientes do período: o valor, as vendas, o ticket, a parte e a parte acumulada */
export function vendasPorCliente(vendas: readonly Venda[], dias: { de: string | null; ate: string | null } | null): { linhas: LinhaClienteVendas[]; total: { vendas: number; valor: number; clientes: number; ticket: number } & SituacaoGrupo } {
  const g = new Map<string, { nome: string; q: number; v: number; ultima: string; s: Soma }>();
  let q = 0, v = 0;
  const st: Soma = { r: 0, a: 0, ve: 0 };
  for (const x of vendas) {
    if (!noPeriodo(x.dia, dias)) continue;
    const c = g.get(x.clienteId) ?? { nome: x.cliente, q: 0, v: 0, ultima: x.dia, s: { r: 0, a: 0, ve: 0 } };
    c.q += 1; c.v += cent(x.valor); somar(c.s, x); somar(st, x);
    if (x.dia > c.ultima) c.ultima = x.dia;
    g.set(x.clienteId, c);
    q += 1; v += cent(x.valor);
  }
  const ordenadas = [...g.entries()].sort((a, b) => b[1].v - a[1].v || compararTexto(a[1].nome, b[1].nome));
  let acc = 0;
  const linhas = ordenadas.map(([clienteId, c], i) => {
    acc += c.v;
    return {
      clienteId, nome: c.nome, posicao: i + 1, vendas: c.q, valor: c.v / 100, ticket: Math.round(c.v / c.q) / 100,
      percentual: v ? um((c.v / v) * 100) : 0, acumulado: v ? um((acc / v) * 100) : 0, ultima: c.ultima, ...daSoma(c.s),
    };
  });
  return { linhas, total: { vendas: q, valor: v / 100, clientes: linhas.length, ticket: q ? Math.round(v / q) / 100 : 0, ...daSoma(st) } };
}

/**
 * Os clientes ativos pela última compra em todo o histórico: há mais tempo sem comprar primeiro; quem nunca comprou,
 * no fim (pelo nome). `minimo`: só quem está há mais de N dias sem comprar (e quem nunca comprou).
 */
export function clientesSemComprar(vendas: readonly Venda[], clientes: readonly { id: string; nome: string }[], hoje: string, minimo?: number | null): LinhaSemComprar[] {
  const g = new Map<string, { ultima: string; q: number; v: number }>();
  for (const x of vendas) {
    if (x.dia > hoje) continue; // a venda com competência futura ainda não aconteceu
    const c = g.get(x.clienteId) ?? { ultima: x.dia, q: 0, v: 0 };
    c.q += 1; c.v += cent(x.valor);
    if (x.dia > c.ultima) c.ultima = x.dia;
    g.set(x.clienteId, c);
  }
  return clientes
    .map((c) => {
      const s = g.get(c.id);
      return { clienteId: c.id, nome: c.nome, ultima: s?.ultima ?? null, dias: s ? diasEntre(s.ultima, hoje) : null, vendas: s?.q ?? 0, valor: (s?.v ?? 0) / 100 };
    })
    .filter((l) => !minimo || l.dias == null || l.dias > minimo)
    .sort((a, b) => Number(a.dias == null) - Number(b.dias == null) || (b.dias ?? 0) - (a.dias ?? 0) || compararTexto(a.nome, b.nome));
}

/** O que cada vendedor vendeu no período; "Sem vendedor" no fim */
export function vendasPorVendedor(vendas: readonly Venda[], dias: { de: string | null; ate: string | null } | null): { linhas: LinhaVendedor[]; total: { vendas: number; valor: number; clientes: number; ticket: number } & SituacaoGrupo } {
  const g = new Map<string, { nome: string; q: number; v: number; clientes: Set<string>; s: Soma }>();
  const todosClientes = new Set<string>();
  let q = 0, v = 0;
  const st: Soma = { r: 0, a: 0, ve: 0 };
  for (const x of vendas) {
    if (!noPeriodo(x.dia, dias)) continue;
    const k = x.vendedorId ?? "";
    const c = g.get(k) ?? { nome: x.vendedorId ? x.vendedor ?? "Vendedor" : "Sem vendedor", q: 0, v: 0, clientes: new Set<string>(), s: { r: 0, a: 0, ve: 0 } };
    c.q += 1; c.v += cent(x.valor); c.clientes.add(x.clienteId); somar(c.s, x); somar(st, x);
    g.set(k, c);
    todosClientes.add(x.clienteId);
    q += 1; v += cent(x.valor);
  }
  const linhas = [...g.entries()]
    .map(([k, c]) => ({
      vendedorId: k || null, nome: c.nome, vendas: c.q, clientes: c.clientes.size, valor: c.v / 100,
      ticket: Math.round(c.v / c.q) / 100, percentual: v ? um((c.v / v) * 100) : 0, ...daSoma(c.s),
    }))
    .sort((a, b) => Number(!a.vendedorId) - Number(!b.vendedorId) || b.valor - a.valor || compararTexto(a.nome, b.nome));
  return { linhas, total: { vendas: q, valor: v / 100, clientes: todosClientes.size, ticket: q ? Math.round(v / q) / 100 : 0, ...daSoma(st) } };
}

/* ── Endereços e arquivos ── */

export interface ParamsVendas { visao?: string | null; sem?: string | null; mes?: string | null; de?: string | null; ate?: string | null; periodo?: string | null; ref?: string | null }

function href(base: string, api: string, p: ParamsVendas, formato?: string) {
  const q = new URLSearchParams();
  if (formato) q.set("formato", formato);
  for (const k of ["visao", "sem", "mes", "de", "ate", "periodo", "ref"] as const) { const v = p[k]; if (v) q.set(k, v); }
  const s = q.toString();
  return `${formato ? api : base}${s ? `?${s}` : ""}`;
}
export const hrefVendasClientes = (p: ParamsVendas = {}, formato?: string) => href(URL_VENDAS_CLIENTES, API_VENDAS_CLIENTES, p, formato);
export const hrefVendasVendedores = (p: ParamsVendas = {}, formato?: string) => href(URL_VENDAS_VENDEDORES, API_VENDAS_VENDEDORES, p, formato);

/** "vendas-por-cliente-2026", "clientes-sem-comprar", "vendas-por-vendedor-2026-03" */
export function arquivoVendas(base: string, dias: { de: string | null; ate: string | null } | null | undefined, mes?: string | null): string {
  if (mes) return `${base}-${mes}`;
  if (dias?.de && dias?.ate) {
    if (dias.de.endsWith("-01-01") && dias.ate === `${dias.de.slice(0, 4)}-12-31`) return `${base}-${dias.de.slice(0, 4)}`;
    return `${base}-${dias.de}-a-${dias.ate}`;
  }
  return base;
}

export const dataBr = (dia: string | null) => (dia ? `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}` : "");

/* ── O Exportar ── */

export function tabelaMaioresClientes(r: ReturnType<typeof vendasPorCliente>, o: { rotuloPeriodo: string; arquivo: string }): RelatorioTabela {
  return {
    titulo: `${TITULO_VENDAS_CLIENTES}: maiores clientes`,
    filtros: [`Competência: ${o.rotuloPeriodo}`],
    secoes: [{
      titulo: "Maiores clientes",
      colunas: [
        { titulo: "Cliente", largura: 34 }, { titulo: "Vendas", tipo: "numero" },
        { titulo: "Valor vendido", tipo: "valor" }, { titulo: "Ticket médio", tipo: "valor" }, { titulo: "% do total", tipo: "percentual" },
        { titulo: "% acumulado", tipo: "percentual" }, { titulo: "Última venda", largura: 12 },
        { titulo: "Recebido", tipo: "valor" }, { titulo: "Em aberto", tipo: "valor" }, { titulo: "Vencido", tipo: "valor" },
      ],
      linhas: [
        ...r.linhas.map((l) => ({ celulas: [`${l.posicao}. ${l.nome}`, l.vendas, l.valor, l.ticket, l.percentual, l.acumulado, dataBr(l.ultima), l.recebido, l.aberto, l.vencido] })),
        ...(r.linhas.length ? [{ celulas: [`Total (${r.total.clientes} ${r.total.clientes === 1 ? "cliente" : "clientes"})`, r.total.vendas, r.total.valor, r.total.ticket, 100, null, null, r.total.recebido, r.total.aberto, r.total.vencido], estilo: "total" as const }] : []),
      ],
      vazio: "Nenhuma venda no período.",
    }],
    arquivo: o.arquivo,
  };
}

export function tabelaSemComprar(linhas: readonly LinhaSemComprar[], o: { minimo: number | null; arquivo: string }): RelatorioTabela {
  return {
    titulo: `${TITULO_VENDAS_CLIENTES}: sem comprar há mais tempo`,
    filtros: ["Todo o histórico, clientes ativos", ...(o.minimo ? [`Sem comprar há mais de ${o.minimo} dias`] : [])],
    secoes: [{
      titulo: "Sem comprar",
      colunas: [
        { titulo: "Cliente", largura: 34 }, { titulo: "Última compra", largura: 13 }, { titulo: "Dias sem comprar", tipo: "numero" },
        { titulo: "Vendas no histórico", tipo: "numero" }, { titulo: "Valor no histórico", tipo: "valor" },
      ],
      linhas: linhas.map((l) => ({ celulas: [l.nome, l.ultima ? dataBr(l.ultima) : "Nunca comprou", l.dias, l.vendas, l.valor] })),
      vazio: "Nenhum cliente nesta faixa.",
    }],
    arquivo: o.arquivo,
  };
}

export function tabelaVendedores(r: ReturnType<typeof vendasPorVendedor>, o: { rotuloPeriodo: string; arquivo: string }): RelatorioTabela {
  return {
    titulo: TITULO_VENDAS_VENDEDORES,
    filtros: [`Competência: ${o.rotuloPeriodo}`],
    secoes: [{
      titulo: "Por vendedor",
      colunas: [
        { titulo: "Vendedor", largura: 28 }, { titulo: "Vendas", tipo: "numero" }, { titulo: "Clientes", tipo: "numero" },
        { titulo: "Valor vendido", tipo: "valor" }, { titulo: "Ticket médio", tipo: "valor" }, { titulo: "% do total", tipo: "percentual" },
        { titulo: "Recebido", tipo: "valor" }, { titulo: "Em aberto", tipo: "valor" }, { titulo: "Vencido", tipo: "valor" },
      ],
      linhas: [
        ...r.linhas.map((l) => ({ celulas: [l.nome, l.vendas, l.clientes, l.valor, l.ticket, l.percentual, l.recebido, l.aberto, l.vencido] })),
        ...(r.linhas.length ? [{ celulas: ["Total", r.total.vendas, r.total.clientes, r.total.valor, r.total.ticket, 100, r.total.recebido, r.total.aberto, r.total.vencido], estilo: "total" as const }] : []),
      ],
      vazio: "Nenhuma venda no período.",
    }],
    arquivo: o.arquivo,
  };
}
