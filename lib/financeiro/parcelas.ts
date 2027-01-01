/**
 * Contas a Receber — parcelas e baixa parcial (regras puras, sem Prisma). A tela usa estas regras para
 * montar/validar o parcelamento e a baixa; o servidor usa as MESMAS para recusar.
 *
 * Modelo: a conta dividida vira o LANÇAMENTO (status PARCELADO: guarda a origem, o total e as notas e sai
 * das somas e listas); cada parcela é uma conta com `lancamentoId`, com vencimento, valor, status e
 * boleto próprios. A baixa pode ser parcial: `valorRecebido` soma os recebimentos e o saldo em aberto é
 * `valor − valorRecebido`.
 */

export const MIN_PARCELAS = 2;
export const MAX_PARCELAS = 48;

/** Uma parcela do plano: vencimento "AAAA-MM-DD" (dia civil) e valor em reais */
export interface ParcelaPlano {
  vencimento: string;
  valor: number;
  /** A forma de receber desta parcela, quando não é a da conta (entrada no PIX, o resto no boleto) */
  forma?: FormaDaParcela | null;
  /** Só na primeira: esta linha é a entrada do orçamento, e as outras dividem o saldo (lib/orcamentos/entrada) */
  entrada?: EntradaDoPlano | null;
}
/** Como a entrada foi combinada: um valor fixo ou uma porcentagem do total */
export interface EntradaDoPlano { tipo: "VALOR" | "PERCENTUAL"; valor: number }
/** O enum FormaPagamento do financeiro */
export type FormaDaParcela = "BOLETO" | "PIX" | "TRANSFERENCIA" | "DINHEIRO" | "CARTAO" | "CHEQUE";
export const FORMAS_DA_PARCELA: readonly FormaDaParcela[] = ["PIX", "BOLETO", "CARTAO", "TRANSFERENCIA", "DINHEIRO", "CHEQUE"];

const cent = (v: number) => Math.round(Number(v) * 100);
const reais = (c: number) => c / 100;
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** "AAAA-MM-DD" + n meses, no mesmo dia (31/01 + 1 mês = 28 ou 29/02: o último dia do mês) */
export function somarMeses(dia: string, meses: number): string {
  const [a, m, d] = dia.slice(0, 10).split("-").map(Number);
  const alvo = new Date(Date.UTC(a, m - 1 + meses, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, ultimo));
  return alvo.toISOString().slice(0, 10);
}

/** "AAAA-MM-DD" + n dias (dia civil, sem fuso) */
export function somarDias(dia: string, dias: number): string {
  const [a, m, d] = dia.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

/**
 * Intervalo entre parcelas (Nova receita): "Mensal, mesmo dia" (padrão, o de sempre) ou "A cada N dias",
 * o jeito do Conta Azul (resposta 3 do Edione, docs/contas-receber/perguntas.md).
 */
export type IntervaloParcelas = { tipo: "MENSAL" } | { tipo: "DIAS"; dias: number };
export const INTERVALO_MENSAL: IntervaloParcelas = { tipo: "MENSAL" };
export const MIN_DIAS_INTERVALO = 1;
export const MAX_DIAS_INTERVALO = 365;
export const DIAS_INTERVALO_PADRAO = 30;

/** O intervalo não vale: dias fora de 1–365 ou não inteiro */
export function motivoIntervaloInvalido(i: IntervaloParcelas): string | null {
  if (i.tipo === "MENSAL") return null;
  if (!Number.isInteger(i.dias) || i.dias < MIN_DIAS_INTERVALO || i.dias > MAX_DIAS_INTERVALO) return `O intervalo vai de ${MIN_DIAS_INTERVALO} a ${MAX_DIAS_INTERVALO} dias.`;
  return null;
}

/** Vencimento da parcela `i` (0 = a primeira) pelo intervalo */
export const vencimentoDaParcela = (primeiro: string, i: number, intervalo: IntervaloParcelas = INTERVALO_MENSAL) =>
  intervalo.tipo === "DIAS" ? somarDias(primeiro, i * intervalo.dias) : somarMeses(primeiro, i);

/**
 * Divide o total em `n` parcelas a partir do primeiro vencimento, no intervalo pedido (padrão: mensal, no
 * mesmo dia). Os centavos que não dividem certo vão na 1ª parcela (ex.: R$ 1.000 em 3× = 333,34 + 333,33 +
 * 333,33) — a soma bate sempre.
 */
export function dividirEmParcelas(total: number, n: number, primeiroVencimento: string, intervalo: IntervaloParcelas = INTERVALO_MENSAL): ParcelaPlano[] {
  const qtd = Math.max(1, Math.floor(n));
  const totalC = cent(total);
  const base = Math.floor(totalC / qtd);
  const sobra = totalC - base * qtd;
  return Array.from({ length: qtd }, (_, i) => ({
    vencimento: vencimentoDaParcela(primeiroVencimento, i, intervalo),
    valor: reais(base + (i === 0 ? sobra : 0)),
  }));
}

/* ───────── Parcelamento da Nova receita (o seletor do Conta Azul: À vista, 1x, 2x … 48x) ───────── */

/** "AVISTA" ou a quantidade de parcelas (1 a 48). 1x é uma conta só, com o 1º vencimento. */
export type Parcelamento = "AVISTA" | number;
export const OPCOES_PARCELAMENTO: Parcelamento[] = ["AVISTA", ...Array.from({ length: MAX_PARCELAS }, (_, i) => i + 1)];
export const rotuloParcelamento = (p: Parcelamento) => (p === "AVISTA" ? "À vista" : `${p}x`);
/** Dias entre a competência e o 1º vencimento, quando parcelado (como no Conta Azul) */
export const DIAS_PRIMEIRO_VENCIMENTO = 30;

/** Vencimento que a tela sugere: à vista = a competência; parcelado (1x ou mais) = competência + 30 dias */
export const vencimentoPadrao = (competencia: string, p: Parcelamento) =>
  p === "AVISTA" ? competencia.slice(0, 10) : somarDias(competencia, DIAS_PRIMEIRO_VENCIMENTO);

/** Vira mais de uma conta (lançamento + parcelas): 2x em diante. À vista e 1x são uma conta só. */
export const geraParcelas = (p: Parcelamento) => p !== "AVISTA" && p >= MIN_PARCELAS;

/** Soma das parcelas (em reais, sem erro de ponto flutuante) */
export const somaParcelas = (ps: { valor: number }[]) => reais(ps.reduce((s, p) => s + cent(p.valor), 0));

const DIA = /^\d{4}-\d{2}-\d{2}$/;
/** O dia "AAAA-MM-DD" existe no calendário (30/02 não) */
export const diaValido = (v: string) => DIA.test(v) && v >= "1900" && v < "2200" && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

/** O plano não vale: quantidade fora de 2–48, valor ≤ 0, data inválida ou soma diferente do total */
export function motivoPlanoInvalido(total: number, parcelas: ParcelaPlano[], maximo = MAX_PARCELAS): string | null {
  if (parcelas.length < MIN_PARCELAS) return `Divida em pelo menos ${MIN_PARCELAS} parcelas.`;
  if (parcelas.length > maximo) return `No máximo ${maximo} parcelas.`;
  for (const [i, p] of parcelas.entries()) {
    if (!p.vencimento || !diaValido(p.vencimento)) return `Informe o vencimento da parcela ${i + 1}.`;
    if (!(cent(p.valor) > 0)) return `A parcela ${i + 1} precisa ter valor maior que zero.`;
  }
  const soma = somaParcelas(parcelas);
  if (cent(soma) !== cent(total)) return `A soma das parcelas (${brl(soma)}) tem que ser igual ao valor da conta (${brl(total)}).`;
  return null;
}

export interface ContaParcelavel {
  status: string;
  excluidaEm?: Date | string | null;
  lancamentoId?: string | null;
  valorRecebido?: unknown;
  boletoStatus?: string | null;
  medicaoId?: string | null;
}

/**
 * Parcelar: só a cobrança em aberto, inteira (sem recebimento nem boleto emitido). Previsão de contrato
 * ou de orçamento ainda não é cobrança (fature antes); a fatura recém-criada (prevista até a nota) pode.
 */
export function motivoNaoParcelar(c: ContaParcelavel): string | null {
  if (c.excluidaEm) return "Esta conta foi excluída.";
  if (c.status === "PARCELADO") return "Esta conta já está parcelada. Atualize a página.";
  if (c.lancamentoId) return "Esta já é uma parcela.";
  if (c.status === "RECEBIDO") return "Conta recebida não se parcela.";
  if (c.status === "CANCELADO") return "Conta cancelada não se parcela.";
  if (c.status === "PERDA") return "Conta em perda não se parcela.";
  if (c.status === "RENEGOCIADO") return "Conta renegociada não se parcela.";
  if (Number(c.valorRecebido ?? 0) > 0) return "Já tem recebimento: não dá mais para parcelar.";
  if (c.boletoStatus === "EMITIDO") return "Cancele o boleto antes de parcelar (cada parcela terá o seu).";
  if (c.status === "PREVISTO" && !c.medicaoId) return "Ainda é previsão: fature antes de parcelar.";
  return null;
}

/* ───────── Baixa parcial: recebido × em aberto ───────── */

export interface ContaSaldo { valor: unknown; valorRecebido?: unknown; status: string }

/**
 * Quanto já entrou. Conta RECEBIDA antiga (de antes dos recebimentos, com valorRecebido 0) entrou inteira.
 */
export function recebidoDaConta(c: ContaSaldo): number {
  const rec = Number(c.valorRecebido ?? 0);
  if (c.status === "RECEBIDO" && rec <= 0) return Number(c.valor);
  return rec;
}

/** O que falta receber (recebida, cancelada, em perda, renegociada ou parcelada = 0: o dinheiro está noutra conta) */
export function saldoDaConta(c: ContaSaldo): number {
  if (c.status === "RECEBIDO" || c.status === "CANCELADO" || c.status === "PARCELADO" || c.status === "PERDA" || c.status === "RENEGOCIADO") return 0;
  return reais(Math.max(0, cent(Number(c.valor)) - cent(Number(c.valorRecebido ?? 0))));
}

/** Tem baixa parcial (entrou uma parte e ainda falta) */
export const recebidaEmParte = (c: ContaSaldo) => saldoDaConta(c) > 0 && Number(c.valorRecebido ?? 0) > 0;

/** O recebimento informado não vale: zero/negativo ou mais que o saldo em aberto */
export function motivoValorRecebimento(c: ContaSaldo, valor: number): string | null {
  if (!(cent(valor) > 0)) return "Informe um valor maior que zero.";
  const saldo = saldoDaConta(c);
  if (cent(valor) > cent(saldo)) return `O valor passa do que falta receber (${brl(saldo)}). Lance a sobra em Juros ou em uma nova receita.`;
  return null;
}

/**
 * Com boleto emitido o banco cobra o valor cheio: receber só uma parte por fora deixaria o cliente pagar
 * de novo. A baixa total (o cliente pagou por fora, de uma vez) continua livre.
 */
export function motivoParcialComBoleto(c: ContaSaldo & { boletoStatus?: string | null }, valor: number): string | null {
  if (c.boletoStatus !== "EMITIDO") return null;
  return cent(valor) < cent(saldoDaConta(c)) ? "Boleto emitido: cancele o boleto para receber só uma parte." : null;
}

/** Recebimento que zera o saldo (quita a conta) */
export const quitaConta = (c: ContaSaldo, valor: number) => cent(valor) >= cent(saldoDaConta(c));

/**
 * O número da conta no conjunto, no formato do Conta Azul: "2/3" (parcela 2 de 3). Função única: lista,
 * gaveta, editor de parcelas e mensagem do boleto usam esta (docs/contas-receber/proposta.md, 1.3).
 * Sem total (a repetição sem fim que já existe no contas a pagar), só o número: "5"
 * (docs/contas-pagar/componente-comum.md, item 4).
 */
export const rotuloNoConjunto = (n?: number | null, total?: number | null) => (n ? (total ? `${n}/${total}` : `${n}`) : null);

/**
 * O número da conta no conjunto, venha de onde vier: a parcela ("2/3", de parcelaNumero/parcelaTotal) ou a ocorrência
 * da repetição ("5/12", de recorrenciaNumero e do número de ocorrências da regra; docs/contas-receber/proposta.md, 1.3).
 */
export interface NoConjunto {
  parcelaNumero?: number | null; parcelaTotal?: number | null;
  recorrenciaNumero?: number | null; recorrenciaTotal?: number | null;
  /** Número da parcela (decisão do Edione, 18/12): a cobrança da competência do contrato ("7/12"; sem fim, "7"),
   * calculada da vigência e da competência (lib/financeiro/serie.ts), nunca gravada */
  contratoParcela?: number | null; contratoParcelaTotal?: number | null;
}
export const numeroNoConjunto = (c: NoConjunto) =>
  rotuloNoConjunto(c.parcelaNumero, c.parcelaTotal) ?? rotuloNoConjunto(c.recorrenciaNumero, c.recorrenciaTotal)
  ?? rotuloNoConjunto(c.contratoParcela, c.contratoParcelaTotal);

/** A posição na série (a coluna "Parcela" ordena por ela): a da parcela, a da ocorrência ou a do contrato; fora de série, null */
export const posicaoNoConjunto = (c: NoConjunto): number | null =>
  (c.parcelaNumero || null) ?? (c.recorrenciaNumero || null) ?? (c.contratoParcela || null);

/** "Parcela 2/3" */
export const rotuloParcela = (c: { parcelaNumero?: number | null; parcelaTotal?: number | null }) => {
  const r = rotuloNoConjunto(c.parcelaNumero, c.parcelaTotal);
  return r ? `Parcela ${r}` : null;
};

/** "Parcela 2/3" ou, na ocorrência da repetição, "Cobrança 5/12": o que o cliente lê no boleto */
export const rotuloNaCobranca = (c: NoConjunto) => {
  const p = rotuloParcela(c);
  if (p) return p;
  const r = rotuloNoConjunto(c.recorrenciaNumero, c.recorrenciaTotal);
  if (r) return `Cobrança ${r}`;
  const k = rotuloNoConjunto(c.contratoParcela, c.contratoParcelaTotal);
  return k ? `Parcela ${k}` : null;
};

/** A descrição gravada da parcela leva " — parcela 2/3" no fim (o e-mail e o WhatsApp mandam assim) */
const SUFIXO_PARCELA = /\s+—\s+parcela\s+\d+\/\d+$/;

/**
 * O resumo do lançamento na lista, como no Conta Azul: "2/3 - Manutenção corretiva" — o número na frente,
 * para nunca sumir quando o texto é cortado, e sem repetir o sufixo da descrição gravada. A ocorrência da repetição
 * também: "5/12 - Locação de 2 splits".
 */
export function resumoDoLancamento(c: { descricao: string } & NoConjunto): string {
  const r = numeroNoConjunto(c);
  return r ? `${r} - ${c.descricao.replace(SUFIXO_PARCELA, "")}` : c.descricao;
}

/**
 * A descrição que vai ao cliente (e-mail e WhatsApp de cobrança). A parcela já tem o número na descrição gravada; a
 * ocorrência da repetição grava a descrição como foi digitada, e o número vai no fim: "Locação de 2 splits — 5/12".
 */
export function descricaoParaCobranca(c: { descricao: string } & NoConjunto): string {
  if (rotuloNoConjunto(c.parcelaNumero, c.parcelaTotal)) return c.descricao;
  const r = numeroNoConjunto(c);
  return r ? `${c.descricao} — ${r}` : c.descricao;
}

/** A mensagem do boleto da parcela começa por "Parcela 2/3"; a da ocorrência, por "Cobrança 5/12" (o que a pessoa escreveu vem depois) */
export function mensagemBoletoDaConta(c: NoConjunto, mensagem?: string | null): string | undefined {
  const r = rotuloNaCobranca(c);
  const m = mensagem?.trim();
  if (!r) return m || undefined;
  return m ? `${r}. ${m}` : r;
}

/** Os campos do número no conjunto a partir da conta lida com `recorrencia: { select: { ocorrencias: true } }` */
export const camposDoConjunto = (c: NoConjunto & { recorrencia?: { ocorrencias: number } | null }): NoConjunto => ({
  parcelaNumero: c.parcelaNumero ?? null, parcelaTotal: c.parcelaTotal ?? null,
  recorrenciaNumero: c.recorrenciaNumero ?? null, recorrenciaTotal: c.recorrencia?.ocorrencias ?? c.recorrenciaTotal ?? null,
  contratoParcela: c.contratoParcela ?? null, contratoParcelaTotal: c.contratoParcelaTotal ?? null,
});

/** Número e descrição da parcela a partir do lançamento: "CR-2026-0042/2" e "… — parcela 2/3" */
export const numeroParcela = (numero: string, i: number) => `${numero}/${i}`;
export const descricaoParcela = (descricao: string, i: number, n: number) => `${descricao} — parcela ${rotuloNoConjunto(i, n)}`.slice(0, 500);

/**
 * Reajuste do total (ex.: retenções da fatura mudaram) nas parcelas, mantendo a proporção de cada uma;
 * os centavos que sobram vão na 1ª. Devolve os valores novos na mesma ordem.
 */
export function reajustarValores(valores: number[], novoTotal: number): number[] {
  const antes = valores.map(cent);
  const totalAntes = antes.reduce((s, v) => s + v, 0);
  const novoC = cent(novoTotal);
  if (totalAntes <= 0) return dividirEmParcelas(novoTotal, valores.length, "2000-01-01").map((p) => p.valor);
  const novos = antes.map((v) => Math.floor((v * novoC) / totalAntes));
  novos[0] += novoC - novos.reduce((s, v) => s + v, 0);
  return novos.map(reais);
}
