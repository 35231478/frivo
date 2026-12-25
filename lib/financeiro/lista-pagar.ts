/**
 * A lista de Contas a pagar no desenho do Conta Azul (docs/contas-pagar/proposta.md, Parte 2; P6), espelho do receber
 * (lib/financeiro/lista-receber.ts, PR 6). Regras puras, sem Prisma, usadas pela página (servidor), pela exportação e
 * pela tela:
 *  - a ORIGEM do filtro (as ligações que a conta já grava);
 *  - a coluna PAGAMENTO (previsão ou vencimento na aberta; o último pagamento na paga);
 *  - a ORDEM das colunas (as do banco e as que só a regra sabe calcular);
 *  - as COLUNAS da tabela e a preferência gravada antes do P6 (ids que mudaram).
 */
import { situacaoPagar } from "@/lib/financeiro-status";
import { LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import type { Prisma } from "@prisma/client";
import type { PreferenciaTabela } from "@/lib/preferencias";

/* ───────── Origem ───────── */

/** As origens do filtro, na ordem da proposta (Parte 2) */
export const ORIGENS_PAGAR = ["MANUAL", "REPETICAO", "NF", "PEDIDO", "DESPESA_CAMPO", "VEICULO", "COMISSAO"] as const;
export type OrigemPagar = (typeof ORIGENS_PAGAR)[number];
export const ROTULO_ORIGEM_PAGAR: Record<OrigemPagar, string> = {
  MANUAL: "Lançamento manual", REPETICAO: "Repetição", NF: "Nota de compra", PEDIDO: "Pedido de compra",
  DESPESA_CAMPO: "Despesa de campo", VEICULO: "Despesa de veículo", COMISSAO: "Fechamento de comissão",
};

/** Os valores de antes do P6 na URL (links e favoritos continuam valendo) */
const ORIGEM_ANTIGA: Record<string, OrigemPagar> = { RECORRENTE: "REPETICAO" };
export const origemPagarDaUrl = (v: string | undefined): OrigemPagar | null => {
  const o = ORIGEM_ANTIGA[v ?? ""] ?? v;
  return (ORIGENS_PAGAR as readonly string[]).includes(o ?? "") ? (o as OrigemPagar) : null;
};

type Where = Prisma.ContaPagarWhereInput;
/** Reembolso de despesa de campo: a conta antiga (1-1), a do grupo ou a antecipada */
const DE_DESPESA_CAMPO: Where = { OR: [{ despesaCampo: { isNot: null } }, { despesasReembolso: { some: {} } }, { reembolsoTipo: { not: null } }] };
const DE_COMISSAO: Where = { fechamentoLinhas: { some: {} } };

/**
 * where (Prisma) de cada origem. O veículo não tem FK na conta (o documento do veículo guarda o id da conta): a página
 * busca os ids antes (`idsVeiculo`). O "Lançamento manual" é o que não é nenhum dos outros.
 */
export function condOrigemPagar(origem: string | undefined, idsVeiculo: string[] = []): Where | null {
  switch (origemPagarDaUrl(origem)) {
    case "REPETICAO": return { recorrenciaId: { not: null } };
    case "NF": return { notaCompraId: { not: null } };
    // A compra recebida sem NF liga pelo recebimento (lib/compras/recebimento-server)
    case "PEDIDO": return { OR: [{ pedidoCompraId: { not: null } }, { recebimentoCompraId: { not: null } }] };
    case "DESPESA_CAMPO": return DE_DESPESA_CAMPO;
    case "VEICULO": return { id: { in: idsVeiculo } };
    case "COMISSAO": return DE_COMISSAO;
    case "MANUAL": return {
      AND: [
        { recorrenciaId: null, notaCompraId: null, pedidoCompraId: null, recebimentoCompraId: null },
        { NOT: DE_DESPESA_CAMPO }, { NOT: DE_COMISSAO },
        ...(idsVeiculo.length ? [{ id: { notIn: idsVeiculo } }] : []),
      ],
    };
    default: return null;
  }
}

/** O que a conta diz da origem (a busca no banco monta: as relações viram sim/não) */
export interface OrigemDaContaPagar {
  recorrenciaId?: string | null; notaCompraId?: string | null; pedidoCompraId?: string | null; recebimentoCompraId?: string | null;
  deDespesaCampo?: boolean; deVeiculo?: boolean; deComissao?: boolean;
}

/**
 * A origem de UMA conta (P8: a coluna Origem da planilha), pelas mesmas regras do filtro (condOrigemPagar). Quando a
 * conta cai em mais de uma, vale a ordem: nota, pedido, repetição, despesa de campo, veículo, comissão; o "Lançamento
 * manual" é o que não é nenhuma delas.
 */
export function origemPagarDaConta(c: OrigemDaContaPagar): OrigemPagar {
  if (c.notaCompraId) return "NF";
  if (c.pedidoCompraId || c.recebimentoCompraId) return "PEDIDO";
  if (c.recorrenciaId) return "REPETICAO";
  if (c.deDespesaCampo) return "DESPESA_CAMPO";
  if (c.deVeiculo) return "VEICULO";
  if (c.deComissao) return "COMISSAO";
  return "MANUAL";
}

/** A origem pede os ids das contas de veículo (sem FK na conta) */
export const origemPedeVeiculo = (origem: string | undefined) => {
  const o = origemPagarDaUrl(origem);
  return o === "VEICULO" || o === "MANUAL";
};

/* ───────── Coluna Pagamento ───────── */

export interface LinhaPagamento {
  status: string; dataVencimento: Date | string | null; dataPagamento?: Date | string | null; previsaoPagamento?: Date | string | null;
}

/**
 * O que a coluna Pagamento mostra (o ⓘ do Conta Azul): na paga, a data do último pagamento; na aberta, a previsão de
 * pagamento e, sem ela, o vencimento, em cinza (`prevista`); na cancelada, nada.
 */
export function dataDaColunaPagamento(c: LinhaPagamento): { data: string | null; prevista: boolean } {
  const iso = (d: Date | string | null | undefined) => (d ? (typeof d === "string" ? d : d.toISOString()) : null);
  if (c.status === "CANCELADO") return { data: null, prevista: false };
  if (c.status === "PAGO_TOTAL") return { data: iso(c.dataPagamento), prevista: false };
  return { data: iso(c.previsaoPagamento) ?? iso(c.dataVencimento), prevista: true };
}

/** A coluna Resumo do lançamento, igual nas listas de contas, no Extrato e na Competência */
export const DICA_COLUNA_RESUMO = "A descrição do lançamento, a categoria e o cliente ou fornecedor.";
export const DICA_COLUNA_ORIGEM = "De onde o lançamento veio: venda, compra ou lançamento financeiro.";
export const DICA_COLUNA_PAGAMENTO = "Na conta paga, a data do pagamento. Na em aberto, em cinza, a previsão de pagamento ou, sem ela, o vencimento.";

/* ───────── Ordem ───────── */

/** As colunas ordenáveis (o `ordem` da URL) */
export const ORDENS_PAGAR = ["vencimento", "pagamento", "parcela", "resumo", "total", "aPagar", "situacao", "forma", "numero", "competencia", "previsao"] as const;
export type OrdemPagar = (typeof ORDENS_PAGAR)[number];
export type Direcao = "asc" | "desc";

/** A ordem pedida na URL (`ordem` e `dir`); sem ela, a de sempre (vencimento, do mais antigo) */
export function lerOrdemPagar(sp: { ordem?: string; dir?: string }): { chave: OrdemPagar; dir: Direcao } {
  const chave = (ORDENS_PAGAR as readonly string[]).includes(sp.ordem ?? "") ? (sp.ordem as OrdemPagar) : "vencimento";
  return { chave, dir: sp.dir === "desc" ? "desc" : "asc" };
}

type Ordem = Prisma.ContaPagarOrderByWithRelationInput;
/** O desempate de sempre: vencimento, a mais nova primeiro, id (a página nunca troca linhas de lugar) */
const DESEMPATE: Ordem[] = [{ dataVencimento: "asc" }, { criadoEm: "desc" }, { id: "asc" }];

/** As que só a regra sabe calcular (a data da coluna Pagamento, o "—" da cancelada, a situação de hoje, o nome da forma) */
export const ORDEM_NA_REGRA_PAGAR: ReadonlySet<OrdemPagar> = new Set(["pagamento", "aPagar", "situacao", "forma", "parcela"]);

/** orderBy do Prisma das colunas do banco (as vazias vão para o fim, nos dois sentidos) */
export function ordemNoBancoPagar(o: { chave: OrdemPagar; dir: Direcao }): Ordem[] {
  const vaziasNoFim = (campo: "dataVencimento" | "dataCompetencia" | "previsaoPagamento"): Ordem => ({ [campo]: { sort: o.dir, nulls: "last" } });
  switch (o.chave) {
    case "vencimento": return o.dir === "asc" ? DESEMPATE : [vaziasNoFim("dataVencimento"), { criadoEm: "desc" }, { id: "asc" }];
    case "resumo": return [{ descricao: o.dir }, ...DESEMPATE];
    case "total": return [{ valorTotal: o.dir }, ...DESEMPATE];
    case "numero": return [{ numero: o.dir }, ...DESEMPATE];
    case "competencia": return [vaziasNoFim("dataCompetencia"), ...DESEMPATE];
    case "previsao": return [vaziasNoFim("previsaoPagamento"), ...DESEMPATE];
    default: return DESEMPATE;
  }
}

/** O que a linha mostra em "A pagar": o saldo; a cancelada mostra "—" (null) */
export function valorAPagar(c: { status: string; saldoRestante: unknown }): number | null {
  if (c.status === "CANCELADO") return null;
  if (c.status === "PAGO_TOTAL") return 0;
  return Number(c.saldoRestante);
}

/**
 * A situação pela urgência: vencidas (a mais antiga primeiro), vence hoje, paga em parte, agendada (P7: já está no
 * banco), a vencer, sem vencimento…
 */
const ORDEM_SITUACAO = ["VENCIDO", "VENCE_HOJE", "PARCIAL", "AGENDADO", "A_VENCER", "PREVISTO", "PAGO", "CANCELADO"];

export interface LinhaOrdemPagar extends LinhaPagamento {
  id: string; saldoRestante: unknown; formaPagamento: string | null;
  agendadoEm?: Date | string | null;
  valorTotal?: unknown;
  /** A posição na série (parcela, duplicata ou ocorrência), só na ordem pela coluna "Parcela" */
  parcela?: number | null;
}

/**
 * Ordena em memória pelas colunas da regra. As vazias ("—", sem forma, sem data) vão para o fim nos dois sentidos; o
 * empate fica na ordem de chegada (a do banco: vencimento, a mais nova, id).
 */
export function ordenarNaRegraPagar<T extends LinhaOrdemPagar>(linhas: T[], o: { chave: OrdemPagar; dir: Direcao }, agora = new Date()): T[] {
  const sinal = o.dir === "asc" ? 1 : -1;
  const chave = (c: T): number | string | null => {
    if (o.chave === "aPagar") return valorAPagar(c);
    if (o.chave === "total") return Number(c.valorTotal ?? 0);
    if (o.chave === "parcela") return c.parcela ?? null;
    if (o.chave === "forma") return c.formaPagamento ? LABELS_FORMA_PAGAMENTO[c.formaPagamento] ?? c.formaPagamento : null;
    if (o.chave === "pagamento") { const d = dataDaColunaPagamento(c).data; return d ? new Date(d).getTime() : null; }
    const sv = situacaoPagar(c.status, c.dataVencimento, c.agendadoEm, agora);
    const i = ORDEM_SITUACAO.indexOf(sv.chave);
    return (i < 0 ? ORDEM_SITUACAO.length : i) * 100_000 - (sv.chave === "VENCIDO" ? Math.min(99_999, sv.diasAtraso) : 0);
  };
  return linhas
    .map((c, i) => ({ c, i, k: chave(c) }))
    .sort((a, b) => {
      if (a.k === null || b.k === null) return a.k === b.k ? a.i - b.i : a.k === null ? 1 : -1;
      const d = typeof a.k === "number" && typeof b.k === "number" ? a.k - b.k : String(a.k).localeCompare(String(b.k), "pt-BR");
      return d !== 0 ? d * sinal : a.i - b.i;
    })
    .map((x) => x.c);
}

/* ───────── Colunas ───────── */

/**
 * A tela da tabela na preferência do usuário. Mudou com o P6 ("contas-pagar" → "contas-pagar-lista"): Fornecedor e
 * Descrição viraram o Resumo; Valor virou Total; e a preferência antiga, com a lista de escondidas dela, mostraria de
 * cara as colunas novas que nascem desligadas.
 */
export const TELA_TABELA_PAGAR = "contas-pagar-lista";
export const TELA_TABELA_PAGAR_ANTIGA = "contas-pagar";

/** As colunas que nascem desligadas (ficam no "Colunas") */
export const COLUNAS_DESLIGADAS_PAGAR = ["numero", "categoria", "centro", "competencia", "forma", "conta", "obra", "previsao"] as const;

/** Coluna de antes → a de agora (as larguras vêm junto); Fornecedor e Descrição não têm par: o Resumo é a elástica */
const COLUNA_NOVA: Record<string, string> = { vencimento: "vencimento", numero: "numero", categoria: "categoria", centro: "centro", situacao: "situacao", valor: "total" };

/**
 * Traz a preferência de antes do P6 para as colunas novas, sem perder o que o usuário escolheu:
 *  - as larguras das colunas que continuam (Valor vira Total);
 *  - escondidas: as desligadas de agora, mais as que ele tinha escondido (Vencimento, Situação), menos Nº, Categoria e
 *    Centro de custo, se ele as tinha ligadas;
 *  - a ordem não vem: a das colunas novas é a do Conta Azul.
 * Sem nada para trazer, devolve null.
 */
export function migrarPreferenciaPagar(antiga: PreferenciaTabela): PreferenciaTabela | null {
  const larguras: Record<string, number> = {};
  for (const [id, px] of Object.entries(antiga.larguras)) if (COLUNA_NOVA[id]) larguras[COLUNA_NOVA[id]] = px;
  let ocultas: string[] | undefined;
  if (antiga.ocultas) {
    const s = new Set<string>(COLUNAS_DESLIGADAS_PAGAR);
    // Nº, Categoria e Centro de custo que ele deixou ligados continuam ligados
    for (const id of ["numero", "categoria", "centro"]) if (!antiga.ocultas.includes(id)) s.delete(id);
    for (const id of antiga.ocultas) if (COLUNA_NOVA[id]) s.add(COLUNA_NOVA[id]);
    ocultas = [...s];
  }
  if (!Object.keys(larguras).length && !ocultas) return null;
  return { larguras, ...(ocultas && { ocultas }) };
}
