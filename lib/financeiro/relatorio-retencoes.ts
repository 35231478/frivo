import { RETENCOES, type ChaveRetencao, type LinhaRetencao } from "@/lib/financeiro/retencoes";
import type { CategoriaDre, MovimentoDre } from "@/lib/financeiro/dre";
import { rotuloFatura } from "@/lib/faturamento/fatura-detalhe";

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
export function hrefRetencoes(p: { ano: number; mes?: number | null }): string {
  const q = new URLSearchParams({ ano: String(p.ano) });
  if (p.mes) q.set("mes", String(p.mes));
  return `${URL_RETENCOES}?${q.toString()}`;
}
export function hrefExportarRetencoes(p: { ano: number; mes?: number | null }): string {
  const q = new URLSearchParams({ ano: String(p.ano) });
  if (p.mes) q.set("mes", String(p.mes));
  return `/api/financeiro/relatorios/retencoes?${q.toString()}`;
}
/** O período do pedido em dias ("AAAA-MM-DD") */
export function diasDoPeriodo(ano: number, mes: number | null): { de: string; ate: string } {
  const mm = (m: number) => String(m).padStart(2, "0");
  if (!mes) return { de: `${ano}-01-01`, ate: `${ano}-12-31` };
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return { de: `${ano}-${mm(mes)}-01`, ate: `${ano}-${mm(mes)}-${String(ultimo).padStart(2, "0")}` };
}

/** Por mês (os 12 do ano, ou só o pedido), por cliente (do maior total) e a lista das faturas (por data) */
export function montarRelatorioRetencoes(ano: number, mes: number | null, todos: readonly ItemRetencao[]): RelatorioRetencoes {
  const { de, ate } = diasDoPeriodo(ano, mes);
  const itens = todos.filter((i) => i.dia >= de && i.dia <= ate && i.total > 0)
    .sort((a, b) => a.dia.localeCompare(b.dia) || a.numero.localeCompare(b.numero, "pt-BR", { numeric: true }));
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
    ano, mes, itens,
    porMes: meses.map((m) => ({ mes: m, ...emReais(porMes.get(m)!) })),
    porCliente: [...porCliente.entries()].map(([clienteId, c]) => ({ clienteId, cliente: c.cliente, ...emReais(c.acc) }))
      .sort((a, b) => b.total - a.total || a.cliente.localeCompare(b.cliente, "pt-BR")),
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

/** As três abas da planilha: por mês, por cliente e as faturas (com os totais) */
export function planilhaRetencoes(r: RelatorioRetencoes): { nome: string; linhas: (string | number)[][]; larguras: number[] }[] {
  const impostos = CHAVES_RETENCAO.map((k) => ROTULO_RETENCAO[k]);
  const valores = (l: LinhaResumo) => [l.base, ...CHAVES_RETENCAO.map((k) => l.valores[k]), l.total];
  const largImp = CHAVES_RETENCAO.map(() => 14);
  return [
    {
      nome: "Por mês",
      linhas: [["Mês", "Lançamentos", "Valor das notas", ...impostos, "Total retido"],
        ...r.porMes.map((m) => [`${MESES_RETENCOES[m.mes - 1]}/${r.ano}`, m.faturas, ...valores(m)]),
        ["Total", r.totais.faturas, ...valores(r.totais)]],
      larguras: [18, 10, 18, ...largImp, 16],
    },
    {
      nome: "Por cliente",
      linhas: [["Cliente", "Lançamentos", "Valor das notas", ...impostos, "Total retido"],
        ...r.porCliente.map((c) => [c.cliente, c.faturas, ...valores(c)]),
        ["Total", r.totais.faturas, ...valores(r.totais)]],
      larguras: [40, 10, 18, ...largImp, 16],
    },
    {
      nome: "Faturas",
      linhas: [["Competência", "Fatura", "Origem", "Cliente", "Valor da nota", ...impostos, "Total retido"],
        ...r.itens.map((i) => [dataBR(i.dia), rotuloLancamento(i), origemRetencao(i), i.cliente, i.base, ...CHAVES_RETENCAO.map((k) => valorDoImposto(i, k)), i.total]),
        ["Total", "", "", "", ...valores(r.totais)]],
      larguras: [14, 20, 16, 40, 16, ...largImp, 16],
    },
  ];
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
