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
import { hrefContaReceber } from "@/lib/financeiro/conta-receber-gestao";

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

/** Um recebimento de conta a receber (ContaReceberRecebimento) */
export interface RecebimentoCaixa {
  id: string;
  valor: unknown;
  /** Dia do recebimento (dia civil gravado à meia-noite UTC; com hora, vale o dia em Brasília) */
  data: Date | string;
  estornadoEm?: Date | string | null;
  conta: { id: string; numero: string; descricao: string; valor: unknown; status: string; excluidaEm?: Date | string | null; nome: string };
}
/** Conta RECEBIDA antiga (antes dos recebimentos: valorRecebido 0): o recebido é o valor, na data de recebimento */
export interface RecebidaAntigaCaixa {
  id: string; numero: string; descricao: string; valor: unknown; status: string; valorRecebido: unknown;
  dataRecebimento: Date | string | null; excluidaEm?: Date | string | null; nome: string;
}
/** Um pagamento de conta a pagar (PagamentoContaPagar) */
export interface PagamentoCaixa {
  id: string;
  valor: unknown;
  dataPagamento: Date | string;
  estornadoEm?: Date | string | null;
  conta: { id: string; numero: string; descricao: string; valorTotal: unknown; status: string; nome: string };
}

export interface MovimentoCaixa {
  id: string;
  tipo: "ENTRADA" | "SAIDA";
  /** "AAAA-MM-DD": o dia em que o dinheiro se mexeu */
  dia: string;
  valor: number;
  /** Pagou ou recebeu só parte da conta */
  parcial: boolean;
  contaId: string;
  numero: string;
  descricao: string;
  /** Cliente (entrada) ou fornecedor (saída) */
  nome: string;
  href: string;
}

export interface Realizado {
  movimentos: MovimentoCaixa[];
  entradas: number;
  saidas: number;
  /** Entradas menos saídas */
  saldo: number;
}

/** Dias civis inclusivos do período ("AAAA-MM-DD"); null = sem limite */
export type DiasPeriodo = { de: string | null; ate: string | null } | null;

const noPeriodo = (dia: string, dias: DiasPeriodo) => !dias || ((!dias.de || dia >= dias.de) && (!dias.ate || dia <= dias.ate));

/** O recebimento entra no caixa? Estornado não entrou; conta cancelada ou excluída fica fora */
export const recebimentoValendo = (r: Pick<RecebimentoCaixa, "estornadoEm" | "conta">) =>
  !r.estornadoEm && r.conta.status !== "CANCELADO" && !r.conta.excluidaEm;
/** A recebida antiga entra no caixa? Só RECEBIDO sem recebimento gravado, com data, não excluída */
export const recebidaAntigaValendo = (c: RecebidaAntigaCaixa) =>
  c.status === "RECEBIDO" && cent(c.valorRecebido) === 0 && !!c.dataRecebimento && !c.excluidaEm;
/** O pagamento sai do caixa? Estornado não saiu; conta cancelada fica fora */
export const pagamentoValendo = (p: Pick<PagamentoCaixa, "estornadoEm" | "conta">) => !p.estornadoEm && p.conta.status !== "CANCELADO";

export const hrefContaPagar = (id: string) => `/financeiro/contas-pagar/${id}`;

/**
 * Monta o Realizado do período: cada recebimento e pagamento pelo dia do dinheiro (em Brasília), na ordem do dia
 * (entradas antes das saídas no mesmo dia). Os totais somam exatamente os movimentos da lista (em centavos).
 */
export function montarRealizado(
  e: { recebimentos: RecebimentoCaixa[]; antigas: RecebidaAntigaCaixa[]; pagamentos: PagamentoCaixa[] },
  dias: DiasPeriodo,
): Realizado {
  const movimentos: MovimentoCaixa[] = [];
  for (const r of e.recebimentos) {
    if (!recebimentoValendo(r)) continue;
    const dia = chaveDiaCivil(r.data);
    if (!noPeriodo(dia, dias)) continue;
    movimentos.push({
      id: `r-${r.id}`, tipo: "ENTRADA", dia, valor: reais(cent(r.valor)), parcial: cent(r.valor) < cent(r.conta.valor),
      contaId: r.conta.id, numero: r.conta.numero, descricao: r.conta.descricao, nome: r.conta.nome, href: hrefContaReceber(r.conta.id),
    });
  }
  for (const c of e.antigas) {
    if (!recebidaAntigaValendo(c)) continue;
    const dia = chaveDiaCivil(c.dataRecebimento!);
    if (!noPeriodo(dia, dias)) continue;
    movimentos.push({
      id: `a-${c.id}`, tipo: "ENTRADA", dia, valor: reais(cent(c.valor)), parcial: false,
      contaId: c.id, numero: c.numero, descricao: c.descricao, nome: c.nome, href: hrefContaReceber(c.id),
    });
  }
  for (const p of e.pagamentos) {
    if (!pagamentoValendo(p)) continue;
    const dia = chaveDiaCivil(p.dataPagamento);
    if (!noPeriodo(dia, dias)) continue;
    movimentos.push({
      id: `p-${p.id}`, tipo: "SAIDA", dia, valor: reais(cent(p.valor)), parcial: cent(p.valor) < cent(p.conta.valorTotal),
      contaId: p.conta.id, numero: p.conta.numero, descricao: p.conta.descricao, nome: p.conta.nome, href: hrefContaPagar(p.conta.id),
    });
  }
  movimentos.sort((a, b) => a.dia.localeCompare(b.dia) || (a.tipo === b.tipo ? 0 : a.tipo === "ENTRADA" ? -1 : 1) || a.numero.localeCompare(b.numero));
  return { movimentos, ...totaisDoRealizado(movimentos) };
}

/** Entradas, saídas e saldo de uma lista de movimentos (em centavos: a soma bate com a lista) */
export function totaisDoRealizado(movimentos: Pick<MovimentoCaixa, "tipo" | "valor">[]) {
  let ent = 0, sai = 0;
  for (const m of movimentos) {
    if (m.tipo === "ENTRADA") ent += cent(m.valor);
    else sai += cent(m.valor);
  }
  return { entradas: reais(ent), saidas: reais(sai), saldo: reais(ent - sai) };
}
