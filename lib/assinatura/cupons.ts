/**
 * Cupons da assinatura do Frivo: as regras puras (sem banco). O servidor está em ./cupons-servidor.
 *
 * A regra do cupom mora no Frivo: o Asaas recebe só o valor já com desconto (nunca o campo `discount` da assinatura,
 * que impede o Pix Automático). Um cupom pode dar:
 *  - dias de teste NO TOTAL (60 = 60 dias desde o 1º dia do teste, não 30 + 60); sem teste, a 1ª fatura fica para depois;
 *  - um desconto por N meses (ou sem prazo): % do preço, valor fixo por mês ou o preço garantido (o preço do plano no dia
 *    em que o cupom foi usado, mesmo que o plano suba antes de assinar).
 * Uma vez por CNPJ; o limite de usos é conferido no UPDATE do banco (dois cadastros ao mesmo tempo não passam dele).
 */
import { MAX_DIAS_TESTE, centavosDoTexto, dataBR, reais } from "@/lib/assinatura/regras";

export const TIPOS_DESCONTO = ["PERCENTUAL", "VALOR_FIXO", "PRECO_GARANTIDO"] as const;
export type TipoDesconto = (typeof TIPOS_DESCONTO)[number];

export const ROTULO_TIPO_DESCONTO: Record<TipoDesconto, string> = {
  PERCENTUAL: "% de desconto",
  VALOR_FIXO: "Valor fixo de desconto",
  PRECO_GARANTIDO: "Preço garantido",
};

/** O menor valor de fatura que o Asaas aceita. */
export const VALOR_MINIMO_FATURA_CENTAVOS = 500;
export const MAX_MESES_CUPOM = 120;

/** O código como fica gravado: sem espaços e em maiúsculas (o cliente digita "fundador" e vale). */
export const normalizarCodigo = (t: unknown) => String(t ?? "").replace(/\s+/g, "").toUpperCase();
export const codigoValido = (c: string) => /^[A-Z0-9][A-Z0-9_-]{2,29}$/.test(c);

/** Os termos de um cupom (e de cada uso: o uso guarda os termos do dia, e editar o cupom não muda quem já usou). */
export interface TermosCupom {
  diasTeste: number | null;
  tipoDesconto: TipoDesconto | null;
  /** PERCENTUAL: de 1 a 99; VALOR_FIXO: centavos por mês; PRECO_GARANTIDO: sem valor. */
  valorDesconto: number | null;
  /** Por quantos meses vale o desconto (null = sem prazo). */
  meses: number | null;
  planoId: string | null;
}

export interface CupomTela extends TermosCupom {
  id: string;
  codigo: string;
  planoNome: string | null;
  /** Último dia em que o cupom pode ser usado (AAAA-MM-DD); null = sem validade. */
  validoAte: string | null;
  limiteUsos: number | null;
  usos: number;
  primeiraContratacao: boolean;
  pausado: boolean;
}

export type DadosCupom = Omit<CupomTela, "id" | "planoNome" | "usos">;
export type ErrosCupom = Partial<Record<"codigo" | "diasTeste" | "tipoDesconto" | "valorDesconto" | "meses" | "planoId" | "validoAte" | "limiteUsos", string>>;

const inteiro = (t: unknown, min: number, max: number): number | null => {
  if (t === null || t === undefined || String(t).trim() === "") return null;
  const n = Number(String(t).trim());
  return Number.isInteger(n) && n >= min && n <= max ? n : NaN;
};

const dataValida = (s: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

/** Lê o cupom vindo do painel do dono. `planos` = os ids que existem (o cupom pode valer só para um deles). */
export function lerCupom(corpo: unknown, planos: string[]): { ok: true; dados: DadosCupom } | { ok: false; erros: ErrosCupom } {
  const c = (corpo && typeof corpo === "object" ? corpo : {}) as Record<string, unknown>;
  const erros: ErrosCupom = {};
  const codigo = normalizarCodigo(c.codigo);
  if (!codigo) erros.codigo = "Informe o código.";
  else if (!codigoValido(codigo)) erros.codigo = "De 3 a 30 letras ou números, sem espaço (pode usar - e _).";

  const diasTeste = inteiro(c.diasTeste, 1, MAX_DIAS_TESTE);
  if (Number.isNaN(diasTeste)) erros.diasTeste = `De 1 a ${MAX_DIAS_TESTE} dias, ou vazio.`;

  const tipoTexto = String(c.tipoDesconto ?? "").trim();
  const tipoDesconto = tipoTexto ? (tipoTexto as TipoDesconto) : null;
  if (tipoDesconto && !(TIPOS_DESCONTO as readonly string[]).includes(tipoDesconto)) erros.tipoDesconto = "Escolha o tipo de desconto.";

  let valorDesconto: number | null = null;
  if (tipoDesconto === "PERCENTUAL") {
    valorDesconto = inteiro(c.valorDesconto, 1, 99);
    if (valorDesconto === null || Number.isNaN(valorDesconto)) erros.valorDesconto = "De 1 a 99 (%).";
  } else if (tipoDesconto === "VALOR_FIXO") {
    valorDesconto = centavosDoTexto(c.valorDesconto);
    if (valorDesconto === null || !Number.isFinite(valorDesconto) || valorDesconto <= 0) erros.valorDesconto = "Informe o desconto por mês, como 100,00.";
  }

  const meses = inteiro(c.meses, 1, MAX_MESES_CUPOM);
  if (Number.isNaN(meses)) erros.meses = `De 1 a ${MAX_MESES_CUPOM} meses, ou vazio para sem prazo.`;
  else if (tipoDesconto === "PRECO_GARANTIDO" && meses === null) erros.meses = "Informe por quantos meses o preço fica garantido.";

  const planoId = String(c.planoId ?? "").trim() || null;
  if (planoId && !planos.includes(planoId)) erros.planoId = "Escolha um dos planos.";

  const validoAte = String(c.validoAte ?? "").trim() || null;
  if (validoAte && !dataValida(validoAte)) erros.validoAte = "Data inválida.";

  const limiteUsos = inteiro(c.limiteUsos, 1, 100_000);
  if (Number.isNaN(limiteUsos)) erros.limiteUsos = "Um número inteiro, ou vazio para ilimitado.";

  if (!diasTeste && !tipoDesconto && !erros.diasTeste && !erros.tipoDesconto) erros.tipoDesconto = "Dê dias de teste, um desconto ou os dois.";

  if (Object.keys(erros).length) return { ok: false, erros };
  return {
    ok: true,
    dados: {
      codigo, diasTeste, tipoDesconto, valorDesconto, meses: tipoDesconto ? meses : null, planoId, validoAte, limiteUsos,
      primeiraContratacao: c.primeiraContratacao !== false, pausado: c.pausado === true,
    },
  };
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** O que o cupom dá, em uma linha ("60 dias de teste no total · preço garantido por 12 meses"). */
export function resumoDoCupom(t: TermosCupom): string {
  const partes: string[] = [];
  if (t.diasTeste) partes.push(`${plural(t.diasTeste, "dia", "dias")} de teste no total`);
  const prazo = t.meses ? ` por ${plural(t.meses, "mês", "meses")}` : "";
  if (t.tipoDesconto === "PERCENTUAL") partes.push(`${t.valorDesconto}% de desconto${prazo}`);
  if (t.tipoDesconto === "VALOR_FIXO") partes.push(`${reais(t.valorDesconto)} de desconto por mês${t.meses ? `, ${plural(t.meses, "mês", "meses")}` : ""}`);
  if (t.tipoDesconto === "PRECO_GARANTIDO") partes.push(`preço garantido${prazo}`);
  return partes.join(" · ");
}

/** O valor da fatura com o desconto (o preço garantido não tira nada: ele só trava o preço base). */
export function valorComDesconto(base: number, t: Pick<TermosCupom, "tipoDesconto" | "valorDesconto">): number {
  if (t.tipoDesconto === "PERCENTUAL" && t.valorDesconto) return Math.round((base * (100 - t.valorDesconto)) / 100);
  if (t.tipoDesconto === "VALOR_FIXO" && t.valorDesconto) return Math.max(base - t.valorDesconto, 0);
  return base;
}

/** O cupom tem desconto que diminui a fatura (e por isso precisa acabar e voltar ao preço cheio no Asaas)? */
export const temDescontoNaFatura = (t: Pick<TermosCupom, "tipoDesconto">) => t.tipoDesconto === "PERCENTUAL" || t.tipoDesconto === "VALOR_FIXO";

/** AAAA-MM-DD + N meses (o dia 31 vira o último dia do mês, quando o mês não tem 31). */
export function somarMeses(chave: string, meses: number): string {
  const [a, m, d] = chave.split("-").map(Number);
  const alvo = new Date(Date.UTC(a, m - 1 + meses, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, ultimo));
  return alvo.toISOString().slice(0, 10);
}

/** AAAA-MM-DD + N dias (negativo volta). */
export function somarDias(chave: string, dias: number): string {
  const d = new Date(`${chave}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Por que o cupom não pode ser usado hoje (null = pode). Só o que depende do cupom; CNPJ e plano o servidor confere. */
export function motivoDoCupom(c: Pick<CupomTela, "codigo" | "pausado" | "validoAte" | "limiteUsos" | "usos">, hoje: string): string | null {
  if (c.pausado) return `O cupom ${c.codigo} está pausado.`;
  if (c.validoAte && c.validoAte < hoje) return `O cupom ${c.codigo} venceu em ${dataBR(c.validoAte)}.`;
  if (c.limiteUsos !== null && c.usos >= c.limiteUsos) return `O cupom ${c.codigo} atingiu o limite de ${plural(c.limiteUsos, "empresa", "empresas")}.`;
  return null;
}

export const MSG_CUPOM_NAO_ENCONTRADO = "Cupom não encontrado. Confira o código.";
export const msgCupomJaUsadoCnpj = (codigo: string) => `Este CNPJ já usou o cupom ${codigo}.`;
export const msgCupomOutroPlano = (codigo: string, plano: string) => `O cupom ${codigo} vale só para o plano ${plano}.`;
export const msgCupomPrimeiraContratacao = (codigo: string) => `O cupom ${codigo} vale só para a primeira contratação.`;
export const msgJaTemCupom = (codigo: string) => `A empresa já usa o cupom ${codigo}. Vale um cupom por empresa.`;
export const MSG_DIAS_DEPOIS_DE_ASSINAR = "Dias de teste valem antes de escolher a forma de pagamento. Esta empresa já escolheu.";
export const MSG_FATURA_MINIMA = `Com este desconto, a fatura fica abaixo do mínimo do Asaas (${reais(VALOR_MINIMO_FATURA_CENTAVOS)}).`;

/** A prévia que a empresa vê antes de confirmar: preço cheio, desconto, valor e até quando vale. */
export interface PreviaPlano {
  planoId: string;
  planoNome: string;
  /** null = o cupom não vale para este plano (motivo). */
  motivo: string | null;
  precoCheioCentavos: number | null;
  valorCentavos: number | null;
  /** "20% de desconto", "R$ 100,00 de desconto", "Preço de R$ 697,00 garantido"; null = sem desconto. */
  desconto: string | null;
  /** Último dia do desconto ou do preço garantido (AAAA-MM-DD, estimado pela 1ª fatura); null = sem prazo ou sem desconto. */
  descontoAte: string | null;
  /** Fim do teste com o cupom (AAAA-MM-DD); null = o cupom não mexe no teste. */
  testeAte: string | null;
}

/**
 * A prévia de um plano: `base` = o preço que valeria sem o cupom; `primeiraFatura` = quando venceria a 1ª fatura
 * (fim do teste ou hoje). O desconto vale nas faturas que vencem antes de primeiraFatura + meses.
 */
export function previaDoPlano(t: TermosCupom, base: number, primeiraFatura: string): Pick<PreviaPlano, "precoCheioCentavos" | "valorCentavos" | "desconto" | "descontoAte"> {
  const valor = valorComDesconto(base, t);
  const ate = t.tipoDesconto && t.meses ? somarDias(somarMeses(primeiraFatura, t.meses), -1) : null;
  let desconto: string | null = null;
  if (t.tipoDesconto === "PERCENTUAL") desconto = `${t.valorDesconto}% de desconto`;
  if (t.tipoDesconto === "VALOR_FIXO") desconto = `${reais(Math.min(t.valorDesconto ?? 0, base))} de desconto`;
  if (t.tipoDesconto === "PRECO_GARANTIDO") desconto = `Preço de ${reais(base)} garantido`;
  return { precoCheioCentavos: base, valorCentavos: valor, desconto, descontoAte: ate };
}
