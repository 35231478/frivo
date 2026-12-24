import { compararTexto } from "@/lib/ordem-texto";
import type { FormatoTabela, RelatorioTabela } from "@/lib/relatorios/tabela";
import { RETENCOES, type ChaveRetencao, type LinhaRetencao } from "@/lib/financeiro/retencoes";
import type { CategoriaDre, MovimentoDre } from "@/lib/financeiro/dre";
import { rotuloFatura } from "@/lib/faturamento/fatura-detalhe";
import { ROTULO_BASE } from "@/lib/relatorios/modelos";
import type { Base } from "@/lib/relatorios/fontes";
import { filtrosEmTexto, type FiltroMontado } from "@/lib/relatorios/montador";
import { GRUPOS_SITUACAO, type GrupoSituacao } from "@/lib/nfse/central";

/**
 * Relatório de retenções na fonte (17/12, item 6; docs/fiscal/iss-retencoes-conta-azul.md): o que os clientes retiveram
 * nas faturas, por mês, por imposto e por cliente: o que o contador pede para conferir as guias. A data é a competência
 * da conta a receber da fatura (a mesma da DRE). Cada fatura entra uma vez, mesmo com mais de uma conta. A receita
 * avulsa com retenção (Nova receita) entra como uma linha, com o número da conta.
 * As mesmas retenções entram na DRE como dedução da receita (movimentosDeRetencao).
 */

export const TITULO_RETENCOES = "Retenções na fonte";
export const URL_RETENCOES = "/financeiro/relatorios/retencoes";
export const CHAVES_RETENCAO: readonly ChaveRetencao[] = RETENCOES.map((d) => d.chave);
export const ROTULO_RETENCAO: Record<ChaveRetencao, string> = Object.fromEntries(RETENCOES.map((d) => [d.chave, d.rotulo])) as Record<ChaveRetencao, string>;
export const MESES_RETENCOES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"] as const;

/** Uma fatura com retenção: a data (competência), o cliente, o valor da nota e cada imposto retido */
export interface ItemRetencao {
  /** A conta a receber da fatura (a 1ª, quando são várias), ou a da receita avulsa */
  contaId: string;
  /** null = receita avulsa (Nova receita), sem fatura */
  medicaoId: string | null;
  /** O número da fatura (ou da conta, na receita avulsa) */
  numero: string;
  /** "AAAA-MM-DD" */
  dia: string;
  clienteId: string;
  cliente: string;
  categoriaId: string | null;
  centroCustoId: string | null;
  /** Valor da nota (base das retenções) */
  base: number;
  linhas: LinhaRetencao[];
  total: number;
  /** Valor dos serviços antes do desconto (sem ele: a base) */
  bruto?: number;
  /** Desconto dos serviços (bruto − base) */
  desconto?: number;
  /** As NFS-e da fatura (número e status); a receita avulsa não tem */
  notas?: { numero: string | null; status: string }[];
}

/* ───────── No formato do "Relatório de impostos" do Conta Azul: uma linha por nota ───────── */

/** A situação da nota fiscal do lançamento (o filtro do Conta Azul): a da central de notas, mais "Sem nota" */
export type SituacaoRetencao = GrupoSituacao | "sem";
export const SITUACOES_RETENCAO: { id: SituacaoRetencao; rotulo: string }[] = [
  ...(Object.keys(GRUPOS_SITUACAO) as GrupoSituacao[]).map((g) => ({ id: g, rotulo: GRUPOS_SITUACAO[g].rotulo })),
  { id: "sem", rotulo: "Sem nota" },
];
const ehSituacao = (v: string | null | undefined): v is SituacaoRetencao => SITUACOES_RETENCAO.some((x) => x.id === v);

/** Com mais de uma NFS-e, vale a mais adiantada: emitida, em transmissão, com falha, cancelada; sem nenhuma, "sem" */
export function situacaoDoItem(it: Pick<ItemRetencao, "notas">): SituacaoRetencao {
  const status = new Set((it.notas ?? []).map((n) => n.status));
  for (const g of ["emitidas", "transmissao", "falha", "canceladas"] as const) {
    if (GRUPOS_SITUACAO[g].status.some((st) => status.has(st))) return g;
  }
  return "sem";
}
/** "NFS-e 28732" (as emitidas, com o número); senão a situação ("Em transmissão", "Sem nota"…) */
export function rotuloNotaDoItem(it: Pick<ItemRetencao, "notas">): string {
  const emitidas = (it.notas ?? []).filter((n) => (GRUPOS_SITUACAO.emitidas.status as readonly string[]).includes(n.status) && n.numero);
  if (emitidas.length) return `NFS-e ${emitidas.map((n) => n.numero).join(", ")}`;
  return SITUACOES_RETENCAO.find((x) => x.id === situacaoDoItem(it))!.rotulo;
}
export const brutoDoItem = (it: ItemRetencao) => it.bruto ?? Math.round((it.base + (it.desconto ?? 0)) * 100) / 100;
export const descontoDoItem = (it: ItemRetencao) => it.desconto ?? 0;
/** O que o cliente paga: o valor da nota menos as retenções */
export const liquidoDoItem = (it: ItemRetencao) => (Math.round(it.base * 100) - Math.round(it.total * 100)) / 100;

/** As colunas de imposto na ordem do Conta Azul (alfabética), com os nomes de lá */
export const COLUNAS_IMPOSTO: { chave: ChaveRetencao; rotulo: string }[] = [
  { chave: "cofins", rotulo: "COFINS" }, { chave: "csll", rotulo: "CSLL" }, { chave: "inss", rotulo: "INSS" },
  { chave: "ir", rotulo: "IRRF" }, { chave: "iss", rotulo: "ISS retido" }, { chave: "pis", rotulo: "PIS" },
];

export interface FiltroRetencoes { situacao: SituacaoRetencao | null; cliente: string | null }
export function lerFiltroRetencoes(sp: { situacao?: string | null; cliente?: string | null }): FiltroRetencoes {
  return { situacao: ehSituacao(sp.situacao) ? sp.situacao : null, cliente: sp.cliente?.trim() || null };
}

export type ValoresPorImposto = Record<ChaveRetencao, number>;
export interface LinhaResumo { valores: ValoresPorImposto; total: number; base: number; faturas: number }
export interface LinhaMes extends LinhaResumo { mes: number }
export interface LinhaCliente extends LinhaResumo { clienteId: string; cliente: string }

export interface RelatorioRetencoes {
  ano: number;
  /** 1 a 12; null = o ano todo */
  mes: number | null;
  porMes: LinhaMes[];
  porCliente: LinhaCliente[];
  itens: ItemRetencao[];
  totais: LinhaResumo;
  filtro: FiltroRetencoes;
  /** Os clientes do período (para o filtro "Cliente"), sem os filtros de situação e cliente */
  clientes: { id: string; nome: string }[];
  /** Os cartões de cima: valor bruto, desconto e líquido do que a lista mostra */
  somas: { bruto: number; desconto: number; liquido: number };
}

const centavos = (v: number) => Math.round(v * 100);
const vazio = (): { valores: Record<ChaveRetencao, number>; total: number; base: number; faturas: number } =>
  ({ valores: Object.fromEntries(CHAVES_RETENCAO.map((k) => [k, 0])) as Record<ChaveRetencao, number>, total: 0, base: 0, faturas: 0 });
/** Soma em centavos (o acumulador) */
function somar(acc: ReturnType<typeof vazio>, it: ItemRetencao) {
  for (const l of it.linhas) acc.valores[l.chave] += centavos(l.valor);
  acc.total += centavos(it.total);
  acc.base += centavos(it.base);
  acc.faturas += 1;
}
const emReais = (acc: ReturnType<typeof vazio>): LinhaResumo => ({
  valores: Object.fromEntries(CHAVES_RETENCAO.map((k) => [k, acc.valores[k] / 100])) as ValoresPorImposto,
  total: acc.total / 100, base: acc.base / 100, faturas: acc.faturas,
});

/** Ano do pedido (2000 a 2100; senão o de hoje) e mês (1 a 12; senão o ano todo) */
export function lerAnoRetencoes(v: string | undefined | null, anoAtual: number): number {
  const n = Number(v);
  return /^\d{4}$/.test(v ?? "") && n >= 2000 && n <= 2100 ? n : anoAtual;
}
export function lerMesRetencoes(v: string | undefined | null): number | null {
  const n = Number(v);
  return /^\d{1,2}$/.test(v ?? "") && n >= 1 && n <= 12 ? n : null;
}
/** Sem escolha em "Filtrar período por", a competência (a data da DRE) */
export const BASE_RETENCOES = "competencia" as const;
type ParamsRetencoes = { ano: number; mes?: number | null; situacao?: string | null; cliente?: string | null; base?: string | null; filtros?: Record<string, string | null> };
function queryRetencoes(p: ParamsRetencoes) {
  const q = new URLSearchParams({ ano: String(p.ano) });
  if (p.mes) q.set("mes", String(p.mes));
  if (p.situacao) q.set("situacao", p.situacao);
  if (p.cliente) q.set("cliente", p.cliente);
  if (p.base && p.base !== BASE_RETENCOES) q.set("base", p.base);
  for (const [k, v] of Object.entries(p.filtros ?? {})) if (v) q.set(k, v);
  return q.toString();
}
export const hrefRetencoes = (p: ParamsRetencoes) => `${URL_RETENCOES}?${queryRetencoes(p)}`;
/** O Exportar (sem formato, a planilha do Excel) */
export const hrefExportarRetencoes = (p: ParamsRetencoes, formato?: FormatoTabela) => `/api/financeiro/relatorios/retencoes?${queryRetencoes(p)}${formato ? `&formato=${formato}` : ""}`;
/** O período do pedido em dias ("AAAA-MM-DD") */
export function diasDoPeriodo(ano: number, mes: number | null): { de: string; ate: string } {
  const mm = (m: number) => String(m).padStart(2, "0");
  if (!mes) return { de: `${ano}-01-01`, ate: `${ano}-12-31` };
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return { de: `${ano}-${mm(mes)}-01`, ate: `${ano}-${mm(mes)}-${String(ultimo).padStart(2, "0")}` };
}

/** Por mês (os 12 do ano, ou só o pedido), por cliente (do maior total) e a lista das faturas (por data) */
export function montarRelatorioRetencoes(
  ano: number, mes: number | null, todos: readonly ItemRetencao[], filtro: FiltroRetencoes = { situacao: null, cliente: null },
): RelatorioRetencoes {
  const { de, ate } = diasDoPeriodo(ano, mes);
  const doPeriodo = todos.filter((i) => i.dia >= de && i.dia <= ate && i.total > 0)
    .sort((a, b) => a.dia.localeCompare(b.dia) || a.numero.localeCompare(b.numero, "pt-BR", { numeric: true }));
  const clientes = [...new Map(doPeriodo.map((i) => [i.clienteId, i.cliente])).entries()]
    .map(([id, nome]) => ({ id, nome })).sort((a, b) => compararTexto(a.nome, b.nome));
  const itens = doPeriodo.filter((i) => (!filtro.situacao || situacaoDoItem(i) === filtro.situacao) && (!filtro.cliente || i.clienteId === filtro.cliente));
  const soma = (f: (i: ItemRetencao) => number) => itens.reduce((t, i) => t + Math.round(f(i) * 100), 0) / 100;
  const meses = mes ? [mes] : Array.from({ length: 12 }, (_, i) => i + 1);
  const porMes = new Map(meses.map((m) => [m, vazio()]));
  const porCliente = new Map<string, { cliente: string; acc: ReturnType<typeof vazio> }>();
  const totais = vazio();
  for (const it of itens) {
    somar(porMes.get(Number(it.dia.slice(5, 7)))!, it);
    if (!porCliente.has(it.clienteId)) porCliente.set(it.clienteId, { cliente: it.cliente, acc: vazio() });
    somar(porCliente.get(it.clienteId)!.acc, it);
    somar(totais, it);
  }
  return {
    ano, mes, itens, filtro, clientes,
    somas: { bruto: soma(brutoDoItem), desconto: soma(descontoDoItem), liquido: soma(liquidoDoItem) },
    porMes: meses.map((m) => ({ mes: m, ...emReais(porMes.get(m)!) })),
    porCliente: [...porCliente.entries()].map(([clienteId, c]) => ({ clienteId, cliente: c.cliente, ...emReais(c.acc) }))
      .sort((a, b) => b.total - a.total || compararTexto(a.cliente, b.cliente)),
    totais: emReais(totais),
  };
}

/** Valor de um imposto na fatura (0 quando não reteve) */
export const valorDoImposto = (it: ItemRetencao, k: ChaveRetencao) => it.linhas.find((l) => l.chave === k)?.valor ?? 0;
/** "Fatura" ou "Receita avulsa" (Nova receita, sem fatura) */
export const origemRetencao = (it: Pick<ItemRetencao, "medicaoId">) => (it.medicaoId ? "Fatura" : "Receita avulsa");
/** O nome do lançamento para quem lê: a fatura como no resto do sistema ("Fatura 2026-0210"); a avulsa, o nº da conta */
export const rotuloLancamento = (it: Pick<ItemRetencao, "medicaoId" | "numero">) => (it.medicaoId ? rotuloFatura(it.numero) : it.numero);
const dataBR = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;

/** As abas da planilha: as notas (o formato do Conta Azul), por mês e por cliente (com os totais) */
export function planilhaRetencoes(r: RelatorioRetencoes): { nome: string; linhas: (string | number)[][]; larguras: number[]; formatos: ("valor" | "data" | undefined)[] }[] {
  // R$ como 1.234,56: as colunas depois do texto (e da contagem de lançamentos)
  const reais = (texto: number, total: number) => Array.from({ length: total }, (_, i) => (i < texto ? undefined : ("valor" as const)));
  const impostos = CHAVES_RETENCAO.map((k) => ROTULO_RETENCAO[k]);
  const valores = (l: LinhaResumo) => [l.base, ...CHAVES_RETENCAO.map((k) => l.valores[k]), l.total];
  const largImp = CHAVES_RETENCAO.map(() => 14);
  const totaisNotas = [r.somas.bruto, r.somas.desconto, ...COLUNAS_IMPOSTO.map((c) => r.totais.valores[c.chave]), r.totais.total, r.somas.liquido];
  return [
    {
      // O "Relatório de impostos" do Conta Azul: uma linha por nota, as colunas de lá
      nome: "Notas",
      linhas: [["Data", "Nota fiscal", "Venda", "Cliente", "Valor bruto", "Desconto", ...COLUNAS_IMPOSTO.map((c) => c.rotulo), "Total de impostos retidos", "Valor líquido"],
        ...r.itens.map((i) => [dataBR(i.dia), rotuloNotaDoItem(i), rotuloLancamento(i), i.cliente, brutoDoItem(i), descontoDoItem(i),
          ...COLUNAS_IMPOSTO.map((c) => valorDoImposto(i, c.chave)), i.total, liquidoDoItem(i)]),
        ["Total", "", "", "", ...totaisNotas]],
      larguras: [12, 20, 20, 40, 16, 14, ...COLUNAS_IMPOSTO.map(() => 14), 18, 16],
      formatos: ["data", ...reais(3, 7 + COLUNAS_IMPOSTO.length)],
    },
    {
      nome: "Por mês",
      linhas: [["Mês", "Lançamentos", "Valor das notas", ...impostos, "Total retido"],
        ...r.porMes.map((m) => [`${MESES_RETENCOES[m.mes - 1]}/${r.ano}`, m.faturas, ...valores(m)]),
        ["Total", r.totais.faturas, ...valores(r.totais)]],
      larguras: [18, 10, 18, ...largImp, 16],
      formatos: reais(2, 4 + CHAVES_RETENCAO.length),
    },
    {
      nome: "Por cliente",
      linhas: [["Cliente", "Lançamentos", "Valor das notas", ...impostos, "Total retido"],
        ...r.porCliente.map((c) => [c.cliente, c.faturas, ...valores(c)]),
        ["Total", r.totais.faturas, ...valores(r.totais)]],
      larguras: [40, 10, 18, ...largImp, 16],
      formatos: reais(2, 4 + CHAVES_RETENCAO.length),
    },
  ];
}

/** As mesmas abas como relatório em tabela: o PDF e o CSV */
export function tabelaRetencoes(r: RelatorioRetencoes & { base?: Base; filtros?: readonly FiltroMontado[] }): RelatorioTabela {
  const situacao = SITUACOES_RETENCAO.find((s) => s.id === r.filtro.situacao)?.rotulo, cliente = r.clientes.find((c) => c.id === r.filtro.cliente)?.nome;
  return {
    titulo: TITULO_RETENCOES, arquivo: nomeArquivoRetencoes(r.ano, r.mes).replace(/\.xlsx$/, ""),
    filtros: [`Período: ${r.mes ? `${MESES_RETENCOES[r.mes - 1]} de ${r.ano}` : r.ano}`, `Situação da nota: ${situacao ?? "Todas"}`, `Cliente: ${cliente ?? "Todos"}`, ...(r.base && r.base !== BASE_RETENCOES ? [`Período por: ${ROTULO_BASE[r.base]}`] : []), ...filtrosEmTexto(r.filtros ?? [])],
    secoes: planilhaRetencoes(r).map((aba) => ({
      titulo: aba.nome, larguraPrimeiraPdf: aba.nome === "Notas" ? 60 : 110,
      colunas: aba.linhas[0].map((t, i) => ({ titulo: String(t), largura: aba.larguras[i], tipo: aba.formatos[i] === "valor" ? "valor" as const : t === "Lançamentos" ? "numero" as const : "texto" as const })),
      linhas: aba.linhas.slice(1).map((celulas, i, todas) => ({ celulas, estilo: i === todas.length - 1 ? "total" as const : "normal" as const })),
    })),
  };
}

export const nomeArquivoRetencoes = (ano: number, mes: number | null) => `retencoes-${ano}${mes ? `-${String(mes).padStart(2, "0")}` : ""}.xlsx`;

/* ───────────────────────── DRE: as retenções como dedução da receita ───────────────────────── */

/** O grupo das retenções na DRE: código 4.01 (Deduções); o rótulo sai sem o código (não é do plano da empresa) */
export const GRUPO_RETENCOES_DRE = "retencoes-na-fonte";
export const ROTULO_GRUPO_RETENCOES_DRE = "Retenções na fonte (pelo cliente)";
const categoriaDoImposto = (k: ChaveRetencao) => `${GRUPO_RETENCOES_DRE}:${k}`;

/** O grupo e as categorias (uma por imposto) que a DRE usa para as retenções */
export function categoriasDeRetencao(): CategoriaDre[] {
  return [
    { id: GRUPO_RETENCOES_DRE, nome: ROTULO_GRUPO_RETENCOES_DRE, grupo: true, codigo: "4.01.99", rotulo: ROTULO_GRUPO_RETENCOES_DRE },
    ...CHAVES_RETENCAO.map((k) => ({ id: categoriaDoImposto(k), nome: ROTULO_RETENCAO[k], grupoId: GRUPO_RETENCOES_DRE })),
  ];
}

/**
 * Os movimentos da DRE para as retenções: a conta a receber entrou pelo líquido (o que o cliente paga); a retenção
 * completa a receita bruta (o valor da nota, na categoria da conta) e sai em Deduções, imposto a imposto. O resultado
 * não muda: só fica à vista quanto da receita ficou retido.
 */
export function movimentosDeRetencao(itens: readonly ItemRetencao[]): MovimentoDre[] {
  const out: MovimentoDre[] = [];
  for (const it of itens) {
    if (!(it.total > 0)) continue;
    out.push({ tipo: "ENTRADA", dia: it.dia, valor: it.total, categoriaId: it.categoriaId, centroCustoId: it.centroCustoId });
    for (const l of it.linhas) {
      if (l.valor > 0) out.push({ tipo: "SAIDA", dia: it.dia, valor: l.valor, categoriaId: categoriaDoImposto(l.chave), centroCustoId: it.centroCustoId });
    }
  }
  return out;
}
