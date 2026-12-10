/**
 * Fluxo de caixa (auditoria 05/12, D6 / F12): duas abas, a escolhida fica na URL (`?aba=`).
 *  - PREVISTO (padrão, sem `aba`): as contas a receber do mês pelo VENCIMENTO, como a tela sempre fez, e (R6, teste
 *    de campo 05/12) as contas a pagar EM ABERTO do mês pelo vencimento, pelo que falta pagar (`saldoRestante`, o
 *    saldo da ficha da conta), com o saldo previsto. Só para quem vê contas a pagar.
 *  - REALIZADO (`aba=realizado`): o dinheiro que entrou e saiu no período, pela DATA DO DINHEIRO: cada recebimento
 *    de conta a receber e cada pagamento de conta a pagar pela data dele (parcial também), com o saldo do período.
 *
 * Regras puras (sem Prisma): a página e os testes usam as MESMAS. O servidor (fluxo-caixa-server) filtra no banco e
 * passa por aqui de novo, então os cards somam exatamente a lista mostrada.
 */
import { chaveDiaCivil } from "@/lib/fuso";
import {
  ehTransferencia, hrefContaPagar, movimentosRealizados, noPeriodo, totaisDosMovimentos,
  type DiasPeriodo, type FontesRealizado, type Movimento,
} from "@/lib/financeiro/movimentos";

export type AbaFluxo = "previsto" | "realizado";
export const ABAS_FLUXO: readonly { id: AbaFluxo; label: string }[] = [
  { id: "previsto", label: "Previsto" },
  { id: "realizado", label: "Realizado" },
];
/** A aba da URL: só "realizado" muda; qualquer outro valor (ou nenhum) é o Previsto de sempre */
export const abaFluxoCaixa = (v: unknown): AbaFluxo => (v === "realizado" ? "realizado" : "previsto");

/**
 * Link da tela numa aba, guardando o mês escolhido (o Previsto fica sem `aba`). FIN-15: o mês vai como `mes=AAAA-MM`,
 * o formato do seletor de período das outras telas (lib/periodo).
 */
export function hrefFluxoCaixa(aba: AbaFluxo, mes: number, ano: number) {
  return `/financeiro/fluxo-caixa?${aba === "realizado" ? "aba=realizado&" : ""}mes=${ano}-${String(mes).padStart(2, "0")}`;
}

/**
 * O mês da tela: `mes=AAAA-MM` (o seletor de período) ou, nos links antigos, `mes=N&ano=AAAA`. Mês ou ano fora da
 * faixa: o mês corrente (`atual`).
 */
export function mesDoFluxo(sp: { mes?: string; ano?: string }, atual: { mes: number; ano: number }): { mes: number; ano: number } {
  const novo = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(sp.mes ?? "");
  const [ano, mes] = novo ? [Number(novo[1]), Number(novo[2])] : [Number(sp.ano) || atual.ano, Number(sp.mes) || atual.mes];
  return mes >= 1 && mes <= 12 && ano >= 2000 && ano <= 2100 ? { mes, ano } : atual;
}

/**
 * Previsto da conta (card "Previsto no mês", soma de cada semana e gráfico): a perda sai do previsto (da conta em
 * perda só conta o que entrou de fato). Da renegociada também: o saldo dela foi para as cobranças da renegociação,
 * que entram cada uma no seu mês.
 */
export const previstoDaConta = (c: { valor: unknown; valorPerda?: unknown; valorRecebido?: unknown; status: string }) =>
  c.status === "RENEGOCIADO" ? Number(c.valorRecebido ?? 0) : Number(c.valor) - (c.status === "PERDA" ? Number(c.valorPerda ?? 0) : 0);

/** A semana do mês do dia (1 a 7 = semana 1 … do dia 29 em diante = semana 5) */
export const semanaDoMes = (dia: number) => Math.min(4, Math.floor((dia - 1) / 7)) + 1;

const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);
const reais = (c: number) => c / 100;

// ── Previsto: contas a pagar ───────────────────────────────────────────────────────────────

/** Conta a pagar em aberto: ainda falta pagar (paga em parte também; vencida também). Cancelada e paga ficam fora */
export const STATUS_PAGAR_EM_ABERTO = ["PENDENTE", "PAGO_PARCIAL", "VENCIDO"] as const;

/** Uma conta a pagar (ContaPagar) para o Previsto */
export interface ContaPagarPrevisto {
  id: string;
  numero: string;
  descricao: string;
  valorTotal: unknown;
  /** O saldo da conta (o mesmo da ficha): valor total menos os pagamentos que valem */
  saldoRestante: unknown;
  status: string;
  /** Dia civil (meia-noite UTC) ou instante (NF-e ao meio-dia UTC): vale o dia em Brasília */
  dataVencimento: Date | string | null;
  /** Fornecedor (fornecedorDaConta) */
  nome: string;
}

export interface SaidaPrevista {
  id: string;
  /** "AAAA-MM-DD": o dia do vencimento */
  dia: string;
  dataVencimento: Date | string;
  /** O que falta pagar (o saldo da conta) */
  valor: number;
  valorTotal: number;
  /** Paga em parte: entra pelo que falta */
  parcial: boolean;
  status: string;
  numero: string;
  descricao: string;
  nome: string;
  href: string;
}

export interface APagarPrevisto {
  contas: SaidaPrevista[];
  /** Soma do que falta pagar das contas da lista */
  total: number;
}

/** A conta a pagar entra no Previsto? Em aberto, com saldo e com vencimento */
export const contaPagarNoPrevisto = (c: Pick<ContaPagarPrevisto, "status" | "saldoRestante" | "dataVencimento">) =>
  (STATUS_PAGAR_EM_ABERTO as readonly string[]).includes(c.status) && cent(c.saldoRestante) > 0 && !!c.dataVencimento;

/**
 * As contas a pagar do período pelo vencimento (dia de Brasília), pelo que falta pagar, na ordem do dia. O total soma
 * exatamente a lista (em centavos).
 */
export function montarAPagarPrevisto(contas: ContaPagarPrevisto[], dias: DiasPeriodo): APagarPrevisto {
  const lista: SaidaPrevista[] = [];
  for (const c of contas) {
    if (!contaPagarNoPrevisto(c)) continue;
    const dia = chaveDiaCivil(c.dataVencimento!);
    if (!noPeriodo(dia, dias)) continue;
    lista.push({
      id: c.id, dia, dataVencimento: c.dataVencimento!, valor: reais(cent(c.saldoRestante)), valorTotal: reais(cent(c.valorTotal)),
      parcial: cent(c.saldoRestante) < cent(c.valorTotal), status: c.status,
      numero: c.numero, descricao: c.descricao, nome: c.nome, href: hrefContaPagar(c.id),
    });
  }
  lista.sort((a, b) => a.dia.localeCompare(b.dia) || a.numero.localeCompare(b.numero));
  return { contas: lista, total: reais(lista.reduce((s, c) => s + cent(c.valor), 0)) };
}

/**
 * Saldo previsto do mês: o que falta receber (A receber e Atrasado) mais o a faturar (orçamentos aprovados ainda sem
 * conta, no mês da previsão) menos o que falta pagar (A pagar). FIN-10: a mesma regra no Painel financeiro e no Fluxo
 * de caixa (antes, o painel somava o a faturar e o fluxo não: dois "Saldo previsto" diferentes para o mesmo mês).
 */
export const saldoPrevisto = (v: { aReceber: number; atrasado: number; aFaturar: number; aPagar: number }) =>
  reais(cent(v.aReceber) + cent(v.atrasado) + cent(v.aFaturar) - cent(v.aPagar));

// ── Realizado ──────────────────────────────────────────────────────────────────────────────

// As regras do dinheiro realizado (o que vale, a data, o valor e a conta) moram em lib/financeiro/movimentos: a
// mesma lista do saldo das contas. Os nomes de sempre continuam daqui.
export {
  hrefContaPagar, pagamentoValendo, recebidaAntigaValendo, recebimentoValendo,
  type DiasPeriodo, type PagamentoCaixa, type RecebidaAntigaCaixa, type RecebimentoCaixa,
} from "@/lib/financeiro/movimentos";

export type MovimentoCaixa = Movimento;

export interface Realizado {
  movimentos: MovimentoCaixa[];
  entradas: number;
  saidas: number;
  /** Entradas menos saídas */
  saldo: number;
}

/**
 * Monta o Realizado do período: cada recebimento e pagamento pelo dia do dinheiro (em Brasília), na ordem do dia
 * (entradas antes das saídas no mesmo dia). Os totais somam exatamente os movimentos da lista (em centavos).
 * A transferência entre contas fica fora: não é receita nem despesa (o fluxo novo, Parte 4, a mostra em linha própria).
 */
export function montarRealizado(e: FontesRealizado, dias: DiasPeriodo): Realizado {
  const movimentos = movimentosRealizados(e, dias).filter((m) => !ehTransferencia(m));
  return { movimentos, ...totaisDosMovimentos(movimentos) };
}

/** Entradas, saídas e saldo de uma lista de movimentos (em centavos: a soma bate com a lista) */
export const totaisDoRealizado = totaisDosMovimentos;
