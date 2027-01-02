/**
 * A lista de Contas a receber no desenho do Conta Azul (docs/contas-receber/proposta.md, Parte 2; PR 6). Regras puras,
 * sem Prisma, usadas pela página (servidor) e pela tela:
 *  - a ORIGEM do filtro (a que a conta já grava e a gaveta já mostra);
 *  - a ORDEM das colunas (as do banco e as que só a regra sabe calcular: "A receber", "Situação", "Forma");
 *  - as COLUNAS da tabela e a preferência gravada antes do PR 6 (ids que mudaram).
 */
import { cobrancaCombinada, statusVisualReceber } from "@/lib/financeiro-status";
import { saldoDaConta } from "@/lib/financeiro/parcelas";
import { LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import type { Prisma } from "@prisma/client";
import type { PreferenciaTabela } from "@/lib/preferencias";

/* ───────── Origem ───────── */

/** As origens do filtro, na ordem da tela */
export const ORIGENS_RECEBER = ["MANUAL", "CONTRATO", "MEDICAO", "OS_ORCAMENTO", "RENEGOCIACAO", "REPETICAO", "OBRA"] as const;
export type OrigemFiltro = (typeof ORIGENS_RECEBER)[number];
export const ROTULO_ORIGEM_FILTRO: Record<OrigemFiltro, string> = {
  MANUAL: "Lançamento manual", CONTRATO: "Contrato", MEDICAO: "Fatura", OS_ORCAMENTO: "OS ou orçamento",
  RENEGOCIACAO: "Renegociação", REPETICAO: "Repetição", OBRA: "Obra",
};

/** Os documentos de origem de uma conta (ou do lançamento da parcela) */
interface DocumentosOrigem {
  medicaoId?: string | null; orcamentoId?: string | null; contratoId?: string | null; projetoId?: string | null;
  /** A medição avulsa é a fatura do "Faturar" da OS ou do orçamento */
  medicaoAvulsa?: boolean | null;
}

/**
 * A origem de UMA conta, com as mesmas regras do filtro (condOrigemReceber): renegociação e repetição são o que a conta é;
 * depois o documento (o da conta ou, na parcela, o do lançamento), na precedência da gaveta; sem nada, lançamento manual.
 * A planilha (Exportar) mostra este rótulo: filtrar por ele traz a conta.
 */
export function origemFiltroDaConta(c: DocumentosOrigem & {
  recorrenciaId?: string | null;
  /** A conta (ou o lançamento dela) foi renegociada para dentro desta: é a renegociação */
  ehRenegociacao?: boolean;
  lancamento?: DocumentosOrigem | null;
}): OrigemFiltro {
  if (c.ehRenegociacao) return "RENEGOCIACAO";
  if (c.recorrenciaId) return "REPETICAO";
  const documento = (d: DocumentosOrigem): OrigemFiltro | null =>
    d.medicaoId ? (d.medicaoAvulsa ? "OS_ORCAMENTO" : "MEDICAO")
      : d.orcamentoId ? "OS_ORCAMENTO" : d.contratoId ? "CONTRATO" : d.projetoId ? "OBRA" : null;
  return documento(c) ?? (c.lancamento ? documento(c.lancamento) : null) ?? "MANUAL";
}

/** As contas do filtro "Conta" (`contas=id1,id2,branco`); null = todas (sem o parâmetro); "nenhuma" = [] */
export function contasDoFiltro(param: string | undefined): string[] | null {
  if (!param?.trim()) return null;
  return param.split(",").map((s) => s.trim()).filter((s) => s && s !== "nenhuma");
}

/* ───────── Rótulos do filtro (a tela, o texto do filtro na impressão e no PDF) ───────── */

/** Os chips de situação de "Mais filtros" (`status`), na ordem da tela */
export const SITUACOES_FILTRO_RECEBER = ["PREVISTO", "A_VENCER", "VENCE_HOJE", "VENCIDO", "PARCIAL", "PAGO", "PERDA", "RENEGOCIADO", "CANCELADO"] as const;
export const ROTULO_SITUACAO_FILTRO: Record<string, string> = {
  PREVISTO: "Previsto", A_VENCER: "A vencer", VENCE_HOJE: "Vence hoje", VENCIDO: "Vencido", PARCIAL: "Recebido em parte", PAGO: "Recebido",
  PERDA: "Perda", RENEGOCIADO: "Renegociada", CANCELADO: "Cancelado",
};
/** A parte da faixa do resumo escolhida (`card`); "A_RECEBER" é o link antigo do A vencer */
export const ROTULO_CARD_RECEBER: Record<string, string> = {
  VENCIDO: "Vencidos", VENCE_HOJE: "Vencem hoje", A_VENCER: "A vencer", A_RECEBER: "A vencer", RECEBIDO: "Recebidos", PERDA: "Perdas", TOTAL: "Total do período",
  // O link do "A receber este mês" do Painel financeiro: Vencidos, Vencem hoje e A vencer juntos
  EM_ABERTO: "Em aberto",
};

/** Sem nenhum documento de origem (a conta, ou o lançamento da parcela) */
const SEM_DOCUMENTO = { medicaoId: null, orcamentoId: null, contratoId: null, projetoId: null };
/** A condição vale na própria conta ou, na parcela, no lançamento (a parcela não tem origem própria) */
const naContaOuLancamento = (cond: object) => ({ OR: [cond, { lancamento: { is: cond } }] });
const EH_RENEGOCIACAO = { OR: [{ renegociadas: { some: {} } }, { lancamento: { is: { renegociadas: { some: {} } } } }] };

/**
 * Faturar o mês (PR2): o filtro "Faturas" (`fatura=1`) — as contas que vêm de uma fatura (medição do contrato, do
 * Faturar o mês ou do Faturar da OS/orçamento), na conta ou, na parcela, no lançamento. Soma às outras origens.
 */
export const condFaturaReceber = (): Prisma.ContaReceberWhereInput => naContaOuLancamento({ medicaoId: { not: null } });

/** A cobrança combinada com o cliente, de fatura ou da obra, no banco (financeiro-status › cobrancaCombinada) */
export const condCobrancaCombinada = (): Prisma.ContaReceberWhereInput => naContaOuLancamento({ OR: [{ medicaoId: { not: null } }, { projetoId: { not: null } }] });

/**
 * where (Prisma) de cada origem. A precedência dos documentos é a da gaveta (origemDaConta): medição, orçamento,
 * contrato, obra. A medição avulsa é a fatura do "Faturar" da OS ou do orçamento: entra em "OS ou orçamento".
 * Renegociação e repetição são o que a conta é; o "Lançamento manual" é o que não é nenhum dos outros.
 */
export function condOrigemReceber(origem: string): Prisma.ContaReceberWhereInput | null {
  switch (origem) {
    case "MEDICAO": return naContaOuLancamento({ medicao: { is: { avulsa: false } } });
    case "OS_ORCAMENTO": return naContaOuLancamento({ OR: [{ medicao: { is: { avulsa: true } } }, { medicaoId: null, orcamentoId: { not: null } }] });
    case "CONTRATO": return naContaOuLancamento({ medicaoId: null, orcamentoId: null, contratoId: { not: null } });
    case "OBRA": return naContaOuLancamento({ medicaoId: null, orcamentoId: null, contratoId: null, projetoId: { not: null } });
    case "RENEGOCIACAO": return EH_RENEGOCIACAO;
    case "REPETICAO": return { recorrenciaId: { not: null } };
    case "MANUAL": return {
      AND: [
        SEM_DOCUMENTO,
        { OR: [{ lancamentoId: null }, { lancamento: { is: SEM_DOCUMENTO } }] },
        { recorrenciaId: null },
        { NOT: EH_RENEGOCIACAO },
      ],
    };
    default: return null;
  }
}

/* ───────── Ordem ───────── */

/** As colunas ordenáveis (o `ordem` da URL) */
export const ORDENS_RECEBER = ["vencimento", "recebimento", "parcela", "resumo", "total", "aReceber", "situacao", "forma", "numero", "competencia", "previsao"] as const;
export type OrdemReceber = (typeof ORDENS_RECEBER)[number];
export type Direcao = "asc" | "desc";

/** A ordem pedida na URL (`ordem` e `dir`); sem ela, a de sempre (vencimento, do mais antigo) */
export function lerOrdemReceber(sp: { ordem?: string; dir?: string }): { chave: OrdemReceber; dir: Direcao } {
  const chave = (ORDENS_RECEBER as readonly string[]).includes(sp.ordem ?? "") ? (sp.ordem as OrdemReceber) : "vencimento";
  return { chave, dir: sp.dir === "desc" ? "desc" : "asc" };
}

/** O desempate de sempre: vencimento, a mais nova primeiro, id (a página nunca troca linhas de lugar) */
type Ordem = Prisma.ContaReceberOrderByWithRelationInput;
const DESEMPATE: Ordem[] = [{ dataVencimento: "asc" }, { criadoEm: "desc" }, { id: "asc" }];

/** As que só a regra sabe calcular (o saldo, a situação pelo dia de hoje, o nome da forma, o número na série, que no
 * contrato sai da vigência e da competência): ordenadas em memória */
export const ORDEM_NA_REGRA: ReadonlySet<OrdemReceber> = new Set(["aReceber", "situacao", "forma", "parcela"]);

/** orderBy do Prisma das colunas do banco (as vazias vão para o fim, nos dois sentidos) */
export function ordemNoBanco(o: { chave: OrdemReceber; dir: Direcao }): Ordem[] {
  const vaziasNoFim = (campo: "dataVencimento" | "dataRecebimento" | "dataCompetencia" | "previsaoRecebimento"): Ordem => ({ [campo]: { sort: o.dir, nulls: "last" } });
  switch (o.chave) {
    case "vencimento": return o.dir === "asc" ? DESEMPATE : [vaziasNoFim("dataVencimento"), { criadoEm: "desc" }, { id: "asc" }];
    case "recebimento": return [vaziasNoFim("dataRecebimento"), ...DESEMPATE];
    case "resumo": return [{ descricao: o.dir }, ...DESEMPATE];
    case "total": return [{ valor: o.dir }, ...DESEMPATE];
    case "numero": return [{ numero: o.dir }, ...DESEMPATE];
    case "competencia": return [vaziasNoFim("dataCompetencia"), ...DESEMPATE];
    case "previsao": return [vaziasNoFim("previsaoRecebimento"), ...DESEMPATE];
    default: return DESEMPATE;
  }
}

/** O que a linha mostra em "A receber": o saldo; a cancelada, a perda e a renegociada mostram "—" (null) */
export function valorAReceber(c: { status: string; valor: unknown; valorRecebido?: unknown }): number | null {
  if (c.status === "CANCELADO" || c.status === "PERDA" || c.status === "RENEGOCIADO") return null;
  return saldoDaConta({ status: c.status, valor: Number(c.valor), valorRecebido: Number(c.valorRecebido ?? 0) });
}

/** A situação pela urgência: vencidas (a mais antiga primeiro), vence hoje, a vencer, previstas, recebidas… */
const ORDEM_SITUACAO = ["VENCIDO", "VENCE_HOJE", "A_VENCER", "PREVISTO", "PAGO", "PERDA", "RENEGOCIADO", "CANCELADO", "PARCELADO"];

export interface LinhaOrdem {
  id: string; status: string; valor: unknown; valorRecebido?: unknown; dataVencimento: Date | string | null; formaPagamento: string | null;
  medicaoId?: string | null; projetoId?: string | null; lancamento?: { medicaoId?: string | null; projetoId?: string | null } | null;
  /** A posição na série (parcela, ocorrência ou contrato), só na ordem pela coluna "Parcela" */
  parcela?: number | null;
}

/**
 * Ordena em memória pelas colunas da regra ("A receber", "Situação", "Forma de pagamento"). As vazias ("—", sem forma)
 * vão para o fim nos dois sentidos; o empate fica na ordem de chegada (a do banco: vencimento, a mais nova, id).
 */
export function ordenarNaRegra<T extends LinhaOrdem>(linhas: T[], o: { chave: OrdemReceber; dir: Direcao }, agora = new Date()): T[] {
  const sinal = o.dir === "asc" ? 1 : -1;
  const chave = (c: T): number | string | null => {
    if (o.chave === "aReceber") return valorAReceber(c);
    if (o.chave === "total") return Number(c.valor);
    if (o.chave === "parcela") return c.parcela ?? null;
    if (o.chave === "forma") return c.formaPagamento ? LABELS_FORMA_PAGAMENTO[c.formaPagamento] ?? c.formaPagamento : null;
    const sv = statusVisualReceber(c.status, c.dataVencimento, agora, cobrancaCombinada(c));
    const i = ORDEM_SITUACAO.indexOf(sv.chave);
    // Vencidas: a de mais dias primeiro (o "-dias" desempata dentro do grupo)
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
 * A tela da tabela na preferência do usuário. Mudou com o PR 6 ("contas-receber" → "contas-receber-lista"): as colunas
 * novas não são as de antes (Cliente e Descrição viraram o Resumo; Valor e Em aberto, Total e A receber), e a
 * preferência antiga, com a lista de escondidas dela, mostraria de cara as colunas novas que nascem desligadas.
 */
export const TELA_TABELA_RECEBER = "contas-receber-lista";
export const TELA_TABELA_RECEBER_ANTIGA = "contas-receber";

/** As colunas que nascem desligadas (ficam no "Colunas") */
export const COLUNAS_DESLIGADAS_RECEBER = ["numero", "categoria", "centro", "competencia", "previsao"] as const;

/** Coluna de antes → a de agora (as larguras vêm junto); Cliente e Descrição não têm par: o Resumo é a elástica */
const COLUNA_NOVA: Record<string, string> = { vencimento: "vencimento", numero: "numero", categoria: "categoria", situacao: "situacao", valor: "total", emAberto: "aReceber" };

/**
 * Traz a preferência de antes do PR 6 para as colunas novas, sem perder o que o usuário escolheu:
 *  - as larguras das colunas que continuam (Valor vira Total; Em aberto, A receber);
 *  - escondidas: as desligadas de agora, mais as que ele tinha escondido (Vencimento, Situação, Em aberto), menos a
 *    Categoria, se ele a tinha ligado;
 *  - a ordem não vem: a das colunas novas é a do Conta Azul.
 * Sem nada para trazer, devolve null.
 */
export function migrarPreferenciaReceber(antiga: PreferenciaTabela): PreferenciaTabela | null {
  const larguras: Record<string, number> = {};
  for (const [id, px] of Object.entries(antiga.larguras)) if (COLUNA_NOVA[id]) larguras[COLUNA_NOVA[id]] = px;
  let ocultas: string[] | undefined;
  if (antiga.ocultas) {
    const s = new Set<string>(COLUNAS_DESLIGADAS_RECEBER);
    if (!antiga.ocultas.includes("categoria")) s.delete("categoria");
    for (const id of antiga.ocultas) if (id !== "numero" && id !== "categoria" && COLUNA_NOVA[id]) s.add(COLUNA_NOVA[id]);
    ocultas = [...s];
  }
  if (!Object.keys(larguras).length && !ocultas) return null;
  return { larguras, ...(ocultas && { ocultas }) };
}
