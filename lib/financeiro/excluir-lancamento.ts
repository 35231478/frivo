/**
 * Excluir o lançamento (receita e despesa), com todas as parcelas quando é parcelado, como no Conta Azul: regras
 * puras, sem Prisma. A janela mostra o que impede antes de pedir o motivo e o servidor recusa com as MESMAS frases
 * (lib/financeiro/excluir-lancamento-server). A parcela já cancelada não impede.
 */
import { emDuvida } from "@/lib/financeiro/boleto-pedido";
import { ROTULO_ALCANCE, temDocumentoFiscal } from "@/lib/financeiro/conta-receber-gestao";
import { ROTULO_ESCOPO } from "@/lib/financeiro/conta-pagar-recorrencia";
import { motivoPedidoInvalido } from "@/lib/financeiro/acoes-lote";
import { MAX_MOTIVO_CANCELAMENTO } from "@/lib/financeiro/motivo-cancelamento";

export const MSG_JA_EXCLUIDA = "Esta conta já foi excluída. Atualize a página.";
export const MSG_EXCLUIR_SO_CANCELADA = "Cancele a conta antes de excluir.";
export const MSG_NAO_PARCELADA = "A conta não é parcelada.";
export const MSG_MOTIVO_EXCLUIR = "Informe o motivo da exclusão.";
export const MSG_ALCANCE_INVALIDO = "Escolha até onde vai a exclusão.";
export const MSG_NAO_REPETE = "O lançamento não se repete. Atualize a página.";

/** O motivo que veio no corpo, ou o erro para a tela (a regra do motivo do cancelamento: pelo menos 3 letras) */
export function lerMotivoExclusao(corpo: unknown): { motivo: string; erro?: undefined } | { erro: string; motivo?: undefined } {
  const bruto = corpo && typeof corpo === "object" ? (corpo as { motivo?: unknown }).motivo : undefined;
  const motivo = typeof bruto === "string" ? bruto.trim() : "";
  if (motivoPedidoInvalido("cancelar", { motivo })) return { erro: MSG_MOTIVO_EXCLUIR };
  if (motivo.length > MAX_MOTIVO_CANCELAMENTO) return { erro: `O motivo vai até ${MAX_MOTIVO_CANCELAMENTO} caracteres.` };
  return { motivo };
}

/* ───────── O que a janela mostra ───────── */

export interface ParcelaExcluir {
  id: string; numero: string;
  /** "2/3" */
  rotulo: string;
  valor: number; status: string;
  /** "AAAA-MM-DD" */
  vencimento: string | null;
  /** Por que esta parcela impede; null = não impede */
  impede: string | null;
}
export interface PreviaExcluir {
  id: string; numero: string; descricao: string; pessoa: string; valor: number;
  /** Vazia na conta avulsa */
  parcelas: ParcelaExcluir[];
  /** O que impede o lançamento inteiro (a origem, a nota fiscal, o mês fechado); null = nada */
  impede: string | null;
  /** O lançamento que se repete: as ocorrências, para a pergunta do alcance. Ausente = não pergunta */
  repeticao?: RepeticaoExcluir | null;
}

/** A frase única da recusa: o que impede o lançamento ou cada parcela que impede, com o número dela; null = pode */
export function recusaDaExclusao(p: Pick<PreviaExcluir, "impede" | "parcelas">): string | null {
  if (p.impede) return p.impede;
  const presas = p.parcelas.filter((x) => x.impede);
  return presas.length ? presas.map((x) => `Parcela ${x.rotulo}: ${x.impede}`).join(" ") : null;
}

/* ───────── O lançamento que se repete: até onde vai a exclusão ───────── */

/** O alcance do Excluir: os dois do Cancelar e do Editar, mais "todas" (inclui as anteriores à escolhida) */
export const ALCANCES_EXCLUIR = ["esta", "proximas", "todas"] as const;
export type AlcanceExcluir = (typeof ALCANCES_EXCLUIR)[number];
/** Os dois primeiros têm o mesmo texto do Cancelar e do Editar de cada lista */
export const rotuloAlcanceExcluir = (lado: "receber" | "pagar", a: AlcanceExcluir): string =>
  a === "todas" ? "Todas as ocorrências" : lado === "receber" ? ROTULO_ALCANCE[a] : ROTULO_ESCOPO[a === "esta" ? "ESTA" : "ESTA_E_PROXIMAS"];

export interface OcorrenciaExcluir extends ParcelaExcluir {
  /** Em relação à escolhida */
  posicao: "antes" | "esta" | "depois";
}
export interface RepeticaoExcluir {
  /** Todas as que ainda existem, da primeira à última */
  ocorrencias: OcorrenciaExcluir[];
  /** Despesa: a regra ainda vale, e excluir as próximas ou todas a encerra */
  encerra: boolean;
}

/** As ocorrências que o alcance pega, saindo ou não */
export const ocorrenciasDoAlcance = <T extends Pick<OcorrenciaExcluir, "posicao">>(ocorrencias: readonly T[], a: AlcanceExcluir): T[] =>
  ocorrencias.filter((o) => o.posicao === "esta" || a === "todas" || (a === "proximas" && o.posicao === "depois"));

/** O alcance que veio no corpo (sem ele, só esta), ou o erro para a tela */
export function lerAlcanceExclusao(corpo: unknown): { alcance: AlcanceExcluir; erro?: undefined } | { erro: string; alcance?: undefined } {
  const a = corpo && typeof corpo === "object" ? (corpo as { alcance?: unknown }).alcance : undefined;
  if (a === undefined || a === null) return { alcance: "esta" };
  return (ALCANCES_EXCLUIR as readonly unknown[]).includes(a) ? { alcance: a as AlcanceExcluir } : { erro: MSG_ALCANCE_INVALIDO };
}

/* ───────── Receita ───────── */

export interface LancamentoReceberExcluir {
  status: string; excluidaEm?: unknown;
  medicaoId?: string | null; orcamentoId?: string | null; contratoId?: string | null;
  projetoMedicaoId?: string | null; projetoParcelaId?: string | null; projetoRetencao?: boolean | null;
  renegociacao?: boolean;
  notas?: { status: string }[];
}
export function impedeLancamentoReceber(c: LancamentoReceberExcluir): string | null {
  if (c.excluidaEm) return MSG_JA_EXCLUIDA;
  if (c.status !== "PARCELADO") return MSG_NAO_PARCELADA;
  if (c.renegociacao) return "O lançamento vem de renegociação: desfaça a renegociação.";
  if (c.medicaoId) return "O lançamento vem de fatura: cancele a fatura.";
  if (c.orcamentoId) return "O lançamento vem de orçamento aprovado: cancele as parcelas.";
  if (c.contratoId) return "O lançamento vem de contrato: cancele as parcelas.";
  if (c.projetoMedicaoId || c.projetoParcelaId || c.projetoRetencao) return "O lançamento vem de obra: ajuste a cobrança pela obra.";
  if (temDocumentoFiscal(c.notas)) return "O lançamento tem nota fiscal: cancele a nota antes de excluir.";
  return null;
}

export interface ParcelaReceberExcluir {
  status: string; valorRecebido?: unknown; boletoStatus?: string | null; boletoPedidoSituacao?: string | null;
  notas?: { status: string }[]; conciliada?: boolean;
}
export function impedeParcelaReceber(c: ParcelaReceberExcluir): string | null {
  if (c.conciliada) return "recebimento conciliado com o extrato do banco. Desfaça a conciliação e estorne antes.";
  if (c.status === "RECEBIDO" || Number(c.valorRecebido ?? 0) > 0) return "já tem recebimento. Estorne antes de excluir.";
  if (c.boletoStatus === "EMITIDO") return "tem boleto em aberto. Cancele o boleto antes de excluir.";
  if (emDuvida(c.boletoPedidoSituacao)) return "o banco ainda não confirmou o boleto. Procure no banco antes de excluir.";
  if (temDocumentoFiscal(c.notas)) return "tem nota fiscal. Cancele a nota antes de excluir.";
  if (c.status === "PERDA") return "está em perda. Reverta a perda antes de excluir.";
  if (c.status === "RENEGOCIADO") return "foi renegociada. Desfaça a renegociação antes de excluir.";
  return null;
}

/* ───────── Despesa ───────── */

export interface ContaPagarExcluir {
  status: string; valorPago?: unknown; conciliada?: boolean;
  /** Nota de compra, pedido ou recebimento de compra */
  deCompra?: boolean;
  /** Lançada pela nota recebida (NF-e ou NFS-e) */
  deNotaRecebida?: boolean;
  deDespesaCampo?: boolean; daFolha?: boolean; doDesempenho?: boolean;
}
export function impedeContaPagar(c: ContaPagarExcluir): string | null {
  if (c.conciliada) return "pagamento conciliado com o extrato do banco. Desfaça a conciliação e estorne antes.";
  if (c.status === "PAGO_TOTAL" || c.status === "PAGO_PARCIAL" || Number(c.valorPago ?? 0) > 0) return "já tem pagamento. Estorne antes de excluir.";
  if (c.deCompra) return "vem de compra. Ajuste pela compra.";
  if (c.deNotaRecebida) return "vem de nota fiscal recebida. Ajuste em Notas recebidas.";
  if (c.deDespesaCampo) return "vem de despesa de campo da OS. Desaprove a despesa na OS.";
  if (c.daFolha) return "vem da folha. Ajuste em Custo de pessoal.";
  if (c.doDesempenho) return "vem do fechamento do desempenho. Reabra o mês do desempenho.";
  return null;
}

/** "já tem pagamento. Estorne…" → "A conta já tem pagamento. Estorne…": a frase da conta avulsa */
export const fraseDaConta = (m: string | null) => (m ? `A conta ${/^(já|vem|tem)/.test(m) ? "" : "tem "}${m}` : null);
