/**
 * Cobrança C6 — a FATURA do cartão de crédito. Regras PURAS: a tela, o servidor e os testes usam as mesmas.
 *
 * O cartão é uma conta financeira do tipo CARTAO_CREDITO, com o dia de fechamento e o dia de vencimento. A fatura é
 * identificada pelo MÊS DO VENCIMENTO ("2027-02" = a fatura que vence em fevereiro de 2027).
 *
 *  - O ciclo: entram na fatura os lançamentos do dia seguinte ao fechamento anterior até o dia do fechamento dela
 *    (padrão Conta Azul: a compra feita no dia do fechamento ainda é da fatura atual).
 *  - Mês curto: o dia 31 (ou 30, 29) vira o último dia do mês.
 *  - O vencimento: no mesmo mês do fechamento quando o dia do vencimento é depois do dia do fechamento; senão, no mês
 *    seguinte.
 *  - Os lançamentos são os movimentos do cartão (lib/financeiro/movimentos): o que saiu do cartão (despesa paga no
 *    cartão, transferência que saiu dele) soma; o que entrou nele e não é pagamento de fatura (estorno, crédito)
 *    desconta.
 *  - A compra lançada no cartão entra na fatura mesmo antes da baixa (padrão Conta Azul: a parcela do mês, a repetição e a
 *    compra ainda em aberto). O vencimento diz a fatura (faturaDoLancamento). O "Pagar fatura" dá a baixa nas que ainda
 *    estão em aberto nela.
 *  - O pagamento da fatura é a transferência que ENTRA no cartão. C7: a transferência gravada pelo "Pagar fatura" traz
 *    a fatura escolhida (`faturaMes`), e vale essa. A transferência comum, sem a fatura, paga as faturas FECHADAS até o
 *    dia dela que ainda devem, da mais antiga para a mais nova (pagar com atraso quita a atrasada, não a que acabou de
 *    fechar); o que sobra, ou tudo, quando nenhuma fechada deve, vai para a fatura aberta no dia (pagar adiantado).
 *  - Saldo anterior (padrão Conta Azul): o que falta de uma fatura passa para a seguinte quando ela fecha, somado aos
 *    lançamentos do mês, sem criar lançamento. A dívida está sempre em UMA fatura só: a última que fechou. O saldo inicial
 *    do cartão entra do mesmo jeito na primeira fatura (negativo = o cartão devia; positivo = crédito).
 *  - A situação: Aberta (até o dia do fechamento), Fechada (a pagar, até o vencimento), Vencida, Paga em parte, Paga, Passou
 *    para a próxima (o que faltava já está na fatura seguinte).
 */

import { z } from "zod";
import { diaIsoExiste } from "@/lib/datas/dia-existe";

const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);
const reais = (c: number) => c / 100;
const dois = (n: number) => String(n).padStart(2, "0");

/** "AAAA-MM" de ano e mês (mês 1–12, pode passar de 12 ou ficar abaixo de 1) */
export function mesDe(ano: number, mes: number): string {
  const d = new Date(Date.UTC(ano, mes - 1, 1));
  return `${d.getUTCFullYear()}-${dois(d.getUTCMonth() + 1)}`;
}
/** O mês somado de n meses ("2027-01", -1 → "2026-12") */
export const somarMeses = (mes: string, n: number) => mesDe(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)) + n);
/** O dia do mês, cortado no último dia ("2027-02", 31 → "2027-02-28") */
export function diaNoMes(mes: string, dia: number): string {
  const ano = Number(mes.slice(0, 4)), m = Number(mes.slice(5, 7));
  const ultimo = new Date(Date.UTC(ano, m, 0)).getUTCDate();
  return `${mes}-${dois(Math.min(dia, ultimo))}`;
}
const diaSeguinte = (dia: string) => new Date(Date.parse(`${dia}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** Os dias do cartão (os dois de 1 a 31). Sem um deles, não há fatura (a tela pede para completar o cadastro) */
export interface DiasCartao { diaFechamento: number | null | undefined; diaVencimento: number | null | undefined }
const valido = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 31;
export const cartaoComDias = (c: DiasCartao): c is { diaFechamento: number; diaVencimento: number } => valido(c.diaFechamento) && valido(c.diaVencimento);

/** O ciclo da fatura de um mês de vencimento */
export interface CicloFatura {
  /** "AAAA-MM": o mês do vencimento (a identidade da fatura) */
  mes: string;
  /** O primeiro dia que entra (o dia seguinte ao fechamento anterior) */
  inicio: string;
  /** O último dia que entra (o do fechamento) */
  fim: string;
  /** O dia do fechamento (ainda entra; a fatura fecha quando ele termina) */
  fechamento: string;
  vencimento: string;
}

/** O mês do fechamento da fatura que vence no mês dado */
const mesDoFechamento = (mesVencimento: string, d: { diaFechamento: number; diaVencimento: number }) =>
  d.diaVencimento > d.diaFechamento ? mesVencimento : somarMeses(mesVencimento, -1);

export function cicloDaFatura(mes: string, d: { diaFechamento: number; diaVencimento: number }): CicloFatura {
  const fechamento = diaNoMes(mesDoFechamento(mes, d), d.diaFechamento);
  const inicio = diaSeguinte(diaNoMes(mesDoFechamento(somarMeses(mes, -1), d), d.diaFechamento));
  return { mes, inicio, fim: fechamento, fechamento, vencimento: diaNoMes(mes, d.diaVencimento) };
}

/** A fatura em que cai um lançamento do dia ("AAAA-MM-DD"): o mês do vencimento */
export function faturaDoDia(dia: string, d: { diaFechamento: number; diaVencimento: number }): string {
  const mes = dia.slice(0, 7);
  // O fechamento deste mês: até ele, a fatura que fecha neste mês; depois, a que fecha no próximo
  const mesFechamento = dia <= diaNoMes(mes, d.diaFechamento) ? mes : somarMeses(mes, 1);
  return d.diaVencimento > d.diaFechamento ? mesFechamento : somarMeses(mesFechamento, 1);
}

/**
 * A fatura da compra lançada no cartão. O vencimento igual ao de uma fatura, depois do dia da compra, é a escolha da
 * pessoa: vale essa fatura, seja qual for o dia da baixa. Nos outros, o dia do vencimento ou o da baixa, o que vier antes
 * (a compra de 05/10 baixada só quando a fatura foi paga continua na fatura de 05/10). `dia` é o que a fatura mostra.
 */
export function faturaDoLancamento(
  l: { vencimento: string | null; competencia: string | null; baixa: string | null }, d: { diaFechamento: number; diaVencimento: number },
): { mes: string; dia: string } | null {
  const { vencimento: v, competencia: c, baixa } = l;
  if (v && c && c < v && v === cicloDaFatura(v.slice(0, 7), d).vencimento) return { mes: v.slice(0, 7), dia: c };
  const dia = v && baixa ? (v < baixa ? v : baixa) : v ?? baixa;
  return dia ? { mes: faturaDoDia(dia, d), dia } : null;
}

/** Os dias do cartão, a partir da conta escolhida num formulário; null = não é cartão ou está sem os dias */
export function diasDoCartao(item: object | null | undefined): { diaFechamento: number; diaVencimento: number } | null {
  const conta = item as { tipo?: unknown; diaFechamento?: unknown; diaVencimento?: unknown } | null | undefined;
  if (!conta || conta.tipo !== "CARTAO_CREDITO" || !conta.diaFechamento || !conta.diaVencimento) return null;
  return { diaFechamento: Number(conta.diaFechamento), diaVencimento: Number(conta.diaVencimento) };
}

/** O vencimento que a tela preenche na compra no cartão (padrão Conta Azul): o da fatura em que o dia da compra cai */
export const vencimentoNoCartao = (dia: string, d: { diaFechamento: number; diaVencimento: number }) => cicloDaFatura(faturaDoDia(dia, d), d).vencimento;

/** A fatura que vence neste dia ("AAAA-MM"); null = nenhuma (a pessoa escolheu outro dia) */
export const faturaQueVence = (vencimento: string, d: { diaFechamento: number; diaVencimento: number }) =>
  cicloDaFatura(vencimento.slice(0, 7), d).vencimento === vencimento ? vencimento.slice(0, 7) : null;

/** As parcelas mensais no cartão: uma em cada fatura, no vencimento dela (o dia 31 volta a 31 depois de fevereiro) */
export function parcelasNasFaturas<T extends { vencimento: string }>(ps: readonly T[], d: { diaFechamento: number; diaVencimento: number }): T[] {
  const mes = ps[0] && faturaQueVence(ps[0].vencimento, d);
  return mes ? ps.map((p, i) => ({ ...p, vencimento: cicloDaFatura(somarMeses(mes, i), d).vencimento })) : [...ps];
}

/** A última fatura que fechou até o dia (a que estava para pagar quando tudo antes dela já foi pago) */
export const faturaPagaNoDia = (dia: string, d: { diaFechamento: number; diaVencimento: number }) => somarMeses(faturaDoDia(dia, d), -1);

/** Um movimento do cartão (o Movimento de lib/financeiro/movimentos, só o que a fatura usa) */
export interface MovimentoCartao {
  id: string;
  origem: string;
  tipo: "ENTRADA" | "SAIDA";
  dia: string;
  valor: number;
  descricao: string;
  nome: string;
  numero: string;
  href: string;
  categoriaId: string | null;
  parcela: string | null;
  /** C7: a fatura que a transferência paga ("AAAA-MM"), quando gravada pelo "Pagar fatura" */
  faturaMes?: string | null;
  /** A fatura da compra, quando o vencimento dela diz (faturaDoLancamento); sem isto, vale o dia */
  mesDaCompra?: string;
  /** A conta a pagar ainda sem baixa: o "Pagar fatura" quita */
  emAberto?: { contaId: string };
}

/** Um lançamento da fatura: o valor com sinal (+ soma na fatura; − desconta) */
export interface LancamentoFatura extends MovimentoCartao { sinal: 1 | -1 }
/**
 * Um pagamento da fatura (a transferência que entrou no cartão). `valor` é o que vai para esta fatura; quando a
 * transferência sem fatura escolhida se divide entre faturas, `valorTransferencia` é o valor inteiro dela
 */
export interface PagamentoFatura { id: string; dia: string; valor: number; descricao: string; nome: string; valorTransferencia?: number }

/** É pagamento de fatura: transferência que entrou no cartão */
export const ehPagamentoDeFatura = (m: Pick<MovimentoCartao, "origem" | "tipo">) => m.origem === "TRANSFERENCIA" && m.tipo === "ENTRADA";

export type SituacaoFatura = "ABERTA" | "FECHADA" | "VENCIDA" | "PAGA_PARCIAL" | "PAGA" | "SEM_LANCAMENTOS" | "PASSOU";

export const ROTULO_SITUACAO_FATURA: Record<SituacaoFatura, string> = {
  ABERTA: "Aberta", FECHADA: "Fechada", VENCIDA: "Vencida", PAGA_PARCIAL: "Paga em parte", PAGA: "Paga", SEM_LANCAMENTOS: "Sem lançamentos",
  PASSOU: "Passou para a próxima",
};

/** A situação no dia de hoje */
export function situacaoDaFatura(f: { total: number; pago: number; fechamento: string; vencimento: string }, hoje: string): SituacaoFatura {
  const total = cent(f.total), pago = cent(f.pago);
  if (hoje <= f.fechamento) return "ABERTA";
  if (total <= 0) return pago > 0 ? "PAGA" : "SEM_LANCAMENTOS";
  if (pago >= total) return "PAGA";
  if (pago > 0) return "PAGA_PARCIAL";
  return hoje > f.vencimento ? "VENCIDA" : "FECHADA";
}

/** Uma fatura montada */
export interface Fatura extends CicloFatura {
  lancamentos: LancamentoFatura[];
  pagamentos: PagamentoFatura[];
  /** O que se deve: débitos − créditos, mais o saldo anterior */
  total: number;
  /** O que faltou da fatura anterior (ou o saldo inicial do cartão, na primeira) e entrou nesta. Zero na fatura que ainda não fechou */
  saldoAnterior: number;
  /** O que faltou nesta e já está na seguinte (ela fechou) */
  passou: number;
  pago: number;
  /**
   * Respostas do Edione (padrão Conta Azul): o que se pagou a mais vira crédito no cartão. O crédito que veio da fatura
   * anterior (pagamento acima do que faltava, ou estornos acima das compras) abate esta fatura
   */
  creditoAnterior: number;
  /** total − crédito anterior − pago (nunca abaixo de zero); o que passou para a seguinte se paga nela */
  aPagar: number;
  /** O que sobra a favor da empresa e passa para a próxima fatura (crédito anterior + pago − total, nunca abaixo de zero) */
  credito: number;
  situacao: SituacaoFatura;
  /** Só começa depois da fatura aberta de hoje (as parcelas dos próximos meses): ainda não se paga */
  futura: boolean;
}

/**
 * A transferência que entrou no cartão sem a fatura escolhida, em ordem de data: paga as faturas já fechadas no dia dela
 * que ainda devem (total − pago − o crédito que veio da anterior), da mais antiga para a mais nova; o que sobra, ou tudo, vai para a fatura aberta no dia.
 */
function distribuirPagamentosSemFatura(
  semFatura: readonly MovimentoCartao[], d: { diaFechamento: number; diaVencimento: number },
  lanc: ReadonlyMap<string, readonly LancamentoFatura[]>, pags: ReadonlyMap<string, readonly PagamentoFatura[]>,
  pagar: (mes: string, p: PagamentoFatura) => void, abertura: { mes: string; devido: number } | null,
) {
  if (!semFatura.length) return;
  const devido = new Map<string, number>();
  for (const [mes, ls] of lanc) devido.set(mes, ls.reduce((s, l) => s + l.sinal * cent(l.valor), 0));
  for (const [mes, ps] of pags) devido.set(mes, (devido.get(mes) ?? 0) - ps.reduce((s, p) => s + cent(p.valor), 0));
  if (abertura) devido.set(abertura.mes, (devido.get(abertura.mes) ?? 0) + abertura.devido);
  // O "Pagar fatura" de uma fatura que trouxe saldo anterior também cobre o que faltava nas de antes
  const meses = [...devido.keys()].sort();
  for (const mes of meses) {
    let sobra = -devido.get(mes)!;
    for (const antes of meses) {
      if (antes >= mes || sobra <= 0) break;
      const parte = Math.min(sobra, Math.max(0, devido.get(antes)!));
      devido.set(antes, devido.get(antes)! - parte);
      devido.set(mes, devido.get(mes)! + parte);
      sobra -= parte;
    }
  }
  const ordem = [...semFatura].sort((a, b) => a.dia.localeCompare(b.dia) || a.id.localeCompare(b.id));
  for (const m of ordem) {
    const inteiro = cent(m.valor);
    const base = { id: m.id, dia: m.dia, descricao: m.descricao, nome: m.nome };
    const partes: [string, number][] = [];
    let resto = inteiro;
    const fechadas = [...devido.keys()].filter((mes) => cicloDaFatura(mes, d).fechamento < m.dia).sort();
    // O crédito da fatura paga a mais passa para a seguinte (como em faturasDoCartao): o que falta já o desconta
    let credito = 0;
    for (const mes of fechadas) {
      if (resto <= 0) break;
      const falta = devido.get(mes)! - credito;
      credito = Math.max(0, -falta);
      if (falta <= 0) continue;
      const parte = Math.min(falta, resto);
      partes.push([mes, parte]);
      devido.set(mes, falta - parte);
      resto -= parte;
    }
    if (resto > 0) {
      const aberta = faturaDoDia(m.dia, d);
      partes.push([aberta, resto]);
      devido.set(aberta, (devido.get(aberta) ?? 0) - resto);
    }
    for (const [mes, parte] of partes) {
      pagar(mes, { ...base, valor: reais(parte), ...(partes.length > 1 ? { valorTransferencia: reais(inteiro) } : {}) });
    }
  }
}

/**
 * As faturas do cartão, da mais nova para a mais antiga: da primeira com movimento até a aberta de hoje (ou a do
 * último lançamento, se ele é depois de hoje). `limite` corta as mais antigas (as futuras não contam). `abertura`: o saldo do cartão antes do
 * primeiro movimento (o saldo inicial do cadastro; negativo = o cartão devia), no dia em que ele começa a valer.
 */
export function faturasDoCartao(
  movimentos: readonly MovimentoCartao[], d: { diaFechamento: number; diaVencimento: number }, hoje: string, limite = 24,
  abertura: { dia: string; saldo: number } | null = null,
): Fatura[] {
  const lanc = new Map<string, LancamentoFatura[]>();
  const pags = new Map<string, PagamentoFatura[]>();
  const meses = new Set<string>([faturaDoDia(hoje, d)]);
  const pagar = (mes: string, p: PagamentoFatura) => { meses.add(mes); pags.set(mes, [...(pags.get(mes) ?? []), p]); };
  const semFatura: MovimentoCartao[] = [];
  for (const m of movimentos) {
    if (ehPagamentoDeFatura(m)) {
      // A fatura escolhida no "Pagar fatura" vale; a transferência comum é distribuída depois, já com os totais
      if (m.faturaMes && MES.test(m.faturaMes)) pagar(m.faturaMes, { id: m.id, dia: m.dia, valor: m.valor, descricao: m.descricao, nome: m.nome });
      else semFatura.push(m);
    } else {
      const mes = m.mesDaCompra ?? faturaDoDia(m.dia, d);
      meses.add(mes);
      lanc.set(mes, [...(lanc.get(mes) ?? []), { ...m, sinal: m.tipo === "SAIDA" ? 1 : -1 }]);
    }
  }
  // O saldo inicial entra na primeira fatura (nunca depois de um movimento: o servidor já recua a abertura)
  const mesAbertura = abertura && cent(abertura.saldo) ? [faturaDoDia(abertura.dia, d), ...meses].sort()[0] : null;
  if (mesAbertura) meses.add(mesAbertura);
  distribuirPagamentosSemFatura(semFatura, d, lanc, pags, pagar, mesAbertura ? { mes: mesAbertura, devido: -cent(abertura!.saldo) } : null);
  const ordenados = [...meses].sort();
  // Do primeiro mês ao último, sem buracos (a fatura sem lançamento também aparece)
  const todos: string[] = [];
  for (let m = ordenados[0]; m <= ordenados[ordenados.length - 1]; m = somarMeses(m, 1)) todos.push(m);
  // Da mais antiga para a mais nova, levando o que sobrou a favor (crédito) ou o que faltou (dívida) de uma para a seguinte
  let creditoCent = 0, dividaCent = 0;
  if (mesAbertura) { creditoCent = Math.max(0, cent(abertura!.saldo)); dividaCent = Math.max(0, -cent(abertura!.saldo)); }
  const montadas = todos.map((mes, i): Fatura => {
    const ciclo = cicloDaFatura(mes, d);
    const lancamentos = (lanc.get(mes) ?? []).sort((a, b) => a.dia.localeCompare(b.dia) || a.numero.localeCompare(b.numero));
    const pagamentos = (pags.get(mes) ?? []).sort((a, b) => a.dia.localeCompare(b.dia));
    const fechou = hoje > ciclo.fechamento;
    const credito = creditoCent;
    // A que ainda não fechou não leva a dívida: ela continua na última fechada (na primeira de todas, não há outra)
    const divida = fechou || i === 0 ? dividaCent : 0;
    const total = divida + lancamentos.reduce((s, l) => s + l.sinal * cent(l.valor), 0);
    const pago = pagamentos.reduce((s, p) => s + cent(p.valor), 0);
    const sobra = credito + pago - total;
    creditoCent = Math.max(0, sobra);
    dividaCent = fechou ? Math.max(0, -sobra) : 0;
    const passou = i + 1 < todos.length && hoje > cicloDaFatura(todos[i + 1], d).fechamento ? dividaCent : 0;
    const base = { total: reais(total), pago: reais(pago), fechamento: ciclo.fechamento, vencimento: ciclo.vencimento };
    return {
      ...ciclo, futura: ciclo.inicio > hoje, lancamentos, pagamentos, ...base, saldoAnterior: reais(divida), creditoAnterior: reais(credito),
      passou: reais(passou), aPagar: reais(Math.max(0, -sobra) - passou), credito: reais(creditoCent),
      // A situação olha o que já cobre a fatura: o pago e o crédito que veio da anterior
      situacao: passou > 0 ? "PASSOU" : situacaoDaFatura({ ...base, pago: reais(pago + credito) }, hoje),
    };
  });
  return montadas.reverse().slice(0, limite + montadas.filter((f) => f.futura).length);
}

/** "fev/2027" */
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const rotuloMesFatura = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]}/${mes.slice(0, 4)}`;

export const MSG_FATURA = {
  semDias: "Informe o dia de fechamento e o dia de vencimento do cartão para ver as faturas.",
  naoECartao: "Esta conta não é um cartão de crédito.",
  vazia: "Nenhum lançamento nesta fatura.",
  ciclo: "A compra feita no dia do fechamento ainda entra nesta fatura.",
  pagamento: "O pagamento é a transferência da conta corrente para o cartão. O \"Pagar fatura\" grava a fatura escolhida; a transferência lançada por fora paga as faturas fechadas que ainda devem, da mais antiga para a mais nova.",
} as const;

/* ------------------------------------------------------------------------------------------------------------------
 * C7 — Pagar fatura: uma transferência da conta de pagamento (a do cadastro do cartão, ou outra escolhida) para o
 * cartão, ligada à fatura. A conciliação dela na conta corrente é a de sempre (a transferência já é candidata).
 * ---------------------------------------------------------------------------------------------------------------- */

export const MSG_PAGAR_FATURA = {
  mes: "Escolha a fatura.",
  faturaNaoEncontrada: "Fatura não encontrada neste cartão. Atualize a página.",
  origem: "Escolha a conta de onde sai o pagamento.",
  origemCartao: "Pague a fatura de uma conta corrente, poupança ou caixa, não de outro cartão.",
  data: "Informe a data do pagamento.",
  valor: "Informe um valor maior que zero.",
  jaPaga: "Esta fatura já está paga. Atualize a página.",
  futura: "Esta fatura ainda não abriu.",
  baixas: (n: number) => (n === 1 ? "O lançamento em aberto fica pago." : `Os ${n} lançamentos em aberto ficam pagos.`),
  passou: "O que faltava nesta fatura já está na seguinte. Pague por ela.",
  /** Pagamento acima do que falta: o excedente fica de crédito no cartão (abate a próxima fatura) */
  credito: (valor: string) => `${valor} a mais ficam de crédito no cartão e abatem a próxima fatura.`,
  pago: (mes: string) => `Pagamento da fatura de ${mes} registrado.`,
} as const;

/** O corpo do "Pagar fatura" */
export const pagarFaturaSchema = z.object({
  mes: z.string({ required_error: MSG_PAGAR_FATURA.mes, invalid_type_error: MSG_PAGAR_FATURA.mes }).trim().regex(MES, MSG_PAGAR_FATURA.mes),
  contaOrigemId: z.string({ required_error: MSG_PAGAR_FATURA.origem, invalid_type_error: MSG_PAGAR_FATURA.origem }).trim().min(1, MSG_PAGAR_FATURA.origem),
  data: z.string({ required_error: MSG_PAGAR_FATURA.data, invalid_type_error: MSG_PAGAR_FATURA.data }).trim().regex(/^\d{4}-\d{2}-\d{2}$/, MSG_PAGAR_FATURA.data).refine(diaIsoExiste, MSG_PAGAR_FATURA.data),
  valor: z.coerce.number({ invalid_type_error: MSG_PAGAR_FATURA.valor }).finite(MSG_PAGAR_FATURA.valor).max(9_999_999_999.99, MSG_PAGAR_FATURA.valor)
    .transform((v) => Math.round(v * 100) / 100).refine((v) => v >= 0.01, MSG_PAGAR_FATURA.valor),
});
export type PagarFaturaDados = z.infer<typeof pagarFaturaSchema>;

/** A descrição da transferência: "Pagamento da fatura fev/2027 — Visa Empresarial" */
export const descricaoPagamentoFatura = (mes: string, cartao: string) => `Pagamento da fatura ${rotuloMesFatura(mes)} — ${cartao}`.slice(0, 200);

/**
 * O valor pode ser pago? Nada a pagar = já paga. Acima do que falta pode (respostas do Edione, padrão Conta Azul): o
 * excedente vira crédito no cartão (creditoDoPagamento)
 */
export function erroDoValorDaFatura(f: Pick<Fatura, "aPagar"> & Partial<Pick<Fatura, "passou" | "futura">>): string | null {
  if (f.futura) return MSG_PAGAR_FATURA.futura;
  return cent(f.aPagar) > 0 ? null : cent(f.passou) > 0 ? MSG_PAGAR_FATURA.passou : MSG_PAGAR_FATURA.jaPaga;
}

/** O que passa do que falta e fica de crédito no cartão (0 = nada) */
export const creditoDoPagamento = (f: Pick<Fatura, "aPagar">, valor: number | null | undefined) => reais(Math.max(0, cent(valor) - cent(f.aPagar)));

/** O "Pagar fatura" aparece: há o que pagar (a fatura aberta também pode ser paga antes do fechamento) */
export const podePagarFatura = (f: Pick<Fatura, "aPagar"> & Partial<Pick<Fatura, "futura">>) => cent(f.aPagar) > 0 && !f.futura;

/** As contas a pagar que o pagamento desta fatura quita: as sem baixa dela e das anteriores (o que faltava nelas já veio para esta) */
export const contasParaBaixar = (faturas: readonly Pick<Fatura, "mes" | "lancamentos">[], mes: string) =>
  [...new Set(faturas.filter((f) => f.mes <= mes).flatMap((f) => f.lancamentos.flatMap((l) => (l.emAberto ? [l.emAberto.contaId] : []))))];
