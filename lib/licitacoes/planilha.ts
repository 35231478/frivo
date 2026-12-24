/**
 * Licitações de ponta a ponta — a PLANILHA DE CUSTOS, o BDI, a proposta, o piso da disputa e o saldo da ata. Regra pura
 * (tela, servidor e testes).
 *
 *  - BDI pela fórmula do Acórdão TCU 2.622/2013:
 *      BDI = ((1 + AC + S + R + G) × (1 + DF) × (1 + L)) / (1 − I) − 1
 *    AC administração central, S seguro, R risco, G garantia, DF despesas financeiras, L lucro e I os tributos sobre o
 *    preço (PIS, COFINS, ISS e CPRB). Tudo em % na tela.
 *  - Preço por unidade da proposta: o custo com o BDI, em centavos (arredondado). Total da linha: preço × quantidade,
 *    em centavos. Total da proposta: a soma das linhas.
 *  - PISO: o mesmo cálculo sem o lucro. Abaixo dele o lance dá prejuízo (os tributos continuam sobre o preço).
 *  - Referência: o preço do órgão por unidade (o teto do edital). Preço acima da referência desclassifica: a tela avisa.
 *  - Saldo da ata: a quantidade da linha menos o que os pedidos já consumiram.
 */
import { round2 as centavos } from "@/lib/arredondar";
import { z } from "zod";

// ---------------------------------------------------------------------------------------------------------------
// Números

/** "1.234,5678" | "1234.56" | 12.5 → número com até `casas` decimais; null vazio; "invalido" */
export function numeroDe(v: unknown, casas = 2, max = 1e12): number | null | "invalido" {
  if (v == null || v === "") return null;
  const fator = 10 ** casas;
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 && v < max ? Math.round(v * fator) / fator : "invalido";
  const s = String(v).trim().replace(/^R\$\s*/, "").replace(/%$/, "").trim();
  if (!s) return null;
  // Com vírgula, ou só com grupos de milhar ("91.000"): o ponto separa o milhar
  const milhar = s.includes(",") || /^\d{1,3}(\.\d{3})+$/.test(s);
  const n = Number(milhar ? s.replace(/\./g, "").replace(",", ".") : s);
  return Number.isFinite(n) && n >= 0 && n < max ? Math.round(n * fator) / fator : "invalido";
}


// ---------------------------------------------------------------------------------------------------------------
// BDI

export const CAMPOS_BDI = ["administracao", "seguro", "risco", "garantia", "despesasFinanceiras", "lucro", "pis", "cofins", "iss", "cprb"] as const;
export type CampoBdi = (typeof CAMPOS_BDI)[number];
export type Bdi = Record<CampoBdi, number>;
export const ROTULO_BDI: Record<CampoBdi, string> = {
  administracao: "Administração central", seguro: "Seguro", risco: "Risco", garantia: "Garantia",
  despesasFinanceiras: "Despesas financeiras", lucro: "Lucro", pis: "PIS", cofins: "COFINS", iss: "ISS", cprb: "CPRB",
};
/** Os tributos sobre o preço (o divisor da fórmula) */
export const TRIBUTOS_BDI: readonly CampoBdi[] = ["pis", "cofins", "iss", "cprb"];

/** Ponto de partida (a pessoa ajusta): faixa usual de serviços do TCU e tributos do lucro presumido com ISS de 5% */
export const BDI_PADRAO: Bdi = {
  administracao: 4, seguro: 0.8, risco: 1.27, garantia: 0, despesasFinanceiras: 1.23, lucro: 7.4, pis: 0.65, cofins: 3, iss: 5, cprb: 0,
};

/** O BDI gravado (Json) → os 10 campos; o que faltar ou vier errado fica no padrão */
export function bdiDe(json: unknown): Bdi {
  const o = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;
  const b = { ...BDI_PADRAO };
  for (const c of CAMPOS_BDI) {
    const v = o[c];
    if (typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 100) b[c] = v;
  }
  return b;
}

/** Os tributos somados (%) */
export const tributosDo = (b: Bdi) => TRIBUTOS_BDI.reduce((s, c) => s + b[c], 0);

/** O BDI em fração (0,2534 = 25,34%). null quando os tributos chegam a 100% */
export function calcularBdi(b: Bdi, op: { semLucro?: boolean } = {}): number | null {
  const p = (c: CampoBdi) => b[c] / 100;
  const i = tributosDo(b) / 100;
  if (i >= 1) return null;
  const lucro = op.semLucro ? 0 : p("lucro");
  return ((1 + p("administracao") + p("seguro") + p("risco") + p("garantia")) * (1 + p("despesasFinanceiras")) * (1 + lucro)) / (1 - i) - 1;
}

const percentual = z.unknown().transform((v, ctx) => {
  const n = numeroDe(v, 2, 100);
  if (n === "invalido") { ctx.addIssue({ code: "custom", message: "De 0 a 99,99." }); return z.NEVER; }
  return n ?? 0;
});
export const bdiSchema = z.object({
  administracao: percentual, seguro: percentual, risco: percentual, garantia: percentual, despesasFinanceiras: percentual,
  lucro: percentual, pis: percentual, cofins: percentual, iss: percentual, cprb: percentual,
}).superRefine((b, ctx) => {
  if (tributosDo(b) >= 100) ctx.addIssue({ code: "custom", path: ["iss"], message: "Os tributos somam 100% ou mais." });
});

// ---------------------------------------------------------------------------------------------------------------
// Linhas e totais

export interface LinhaPlanilha {
  id: string;
  quantidade: number;
  custoUnitario: number | null;
  precoReferencia: number | null;
  precoFinal?: number | null;
}

export interface LinhaCalculada {
  id: string;
  /** Preço por unidade da proposta (custo com o BDI); null sem custo */
  preco: number | null;
  /** Preço × quantidade */
  total: number | null;
  custoTotal: number | null;
  referenciaTotal: number | null;
  /** O preço passa da referência do órgão */
  acimaDaReferencia: boolean;
}

export interface TotaisPlanilha {
  bdi: number | null;
  linhas: LinhaCalculada[];
  custo: number;
  proposta: number;
  /** A proposta com o BDI sem lucro: abaixo disso, prejuízo */
  piso: number;
  referencia: number | null;
  /** Linhas sem custo (a proposta ainda não fecha) */
  semCusto: number;
  acimaDaReferencia: number;
  /** Desconto da proposta sobre a referência (fração), quando todas as linhas têm referência */
  descontoSobreReferencia: number | null;
}

export function calcularPlanilha(linhas: LinhaPlanilha[], b: Bdi): TotaisPlanilha {
  const bdi = calcularBdi(b);
  const bdiPiso = calcularBdi(b, { semLucro: true });
  let custo = 0, proposta = 0, piso = 0, referencia = 0, semCusto = 0, acima = 0, todasComReferencia = linhas.length > 0;
  const calc = linhas.map((l): LinhaCalculada => {
    const q = l.quantidade;
    const custoTotal = l.custoUnitario == null ? null : centavos(l.custoUnitario * q);
    const preco = l.custoUnitario == null || bdi == null ? null : centavos(l.custoUnitario * (1 + bdi));
    const total = preco == null ? null : centavos(preco * q);
    const referenciaTotal = l.precoReferencia == null ? null : centavos(l.precoReferencia * q);
    const acimaDaReferencia = preco != null && l.precoReferencia != null && preco > l.precoReferencia;
    if (l.custoUnitario == null) semCusto++;
    if (acimaDaReferencia) acima++;
    if (custoTotal != null) custo += custoTotal;
    if (total != null) proposta += total;
    if (l.custoUnitario != null && bdiPiso != null) piso += centavos(centavos(l.custoUnitario * (1 + bdiPiso)) * q);
    if (referenciaTotal != null) referencia += referenciaTotal; else todasComReferencia = false;
    return { id: l.id, preco, total, custoTotal, referenciaTotal, acimaDaReferencia };
  });
  const ref = linhas.some((l) => l.precoReferencia != null) ? centavos(referencia) : null;
  return {
    bdi, linhas: calc, custo: centavos(custo), proposta: centavos(proposta), piso: centavos(piso), referencia: ref,
    semCusto, acimaDaReferencia: acima,
    descontoSobreReferencia: todasComReferencia && ref && semCusto === 0 ? 1 - centavos(proposta) / ref : null,
  };
}

/** O lance diante do piso: o lucro que sobra (fração do lance) e se dá prejuízo */
export function lanceDiantePiso(valor: number, t: Pick<TotaisPlanilha, "piso" | "proposta">): { abaixoDoPiso: boolean; folga: number | null } {
  if (!t.piso) return { abaixoDoPiso: false, folga: null };
  return { abaixoDoPiso: valor < t.piso, folga: centavos(valor - t.piso) };
}

// ---------------------------------------------------------------------------------------------------------------
// Validação da linha e da proposta

const texto = (max: number) => z.string().trim().max(max, `Até ${max} caracteres.`).optional().nullable().transform((v) => v || null);
const decimal = (casas: number, obrigatorio?: string) => z.unknown().transform((v, ctx) => {
  const n = numeroDe(v, casas);
  if (n === "invalido") { ctx.addIssue({ code: "custom", message: "Valor inválido. Confira o campo." }); return z.NEVER; }
  if (n == null && obrigatorio) { ctx.addIssue({ code: "custom", message: obrigatorio }); return z.NEVER; }
  return n;
});

export const itemSchema = z.object({
  lote: texto(40),
  numero: texto(40),
  descricao: z.string({ required_error: "Descreva o item." }).trim().min(2, "Descreva o item.").max(2000, "Até 2000 caracteres."),
  unidade: texto(20),
  quantidade: decimal(3, "Informe a quantidade.").refine((n) => n == null || n > 0, "Maior que zero."),
  custoUnitario: decimal(4),
  precoReferencia: decimal(4),
});
export type ItemInput = z.infer<typeof itemSchema>;

export const precoFinalSchema = z.object({ precoFinal: decimal(4) });

export interface Proposta { validadeDias: number; prazo: string | null; condicoes: string | null }
export const PROPOSTA_PADRAO: Proposta = { validadeDias: 60, prazo: null, condicoes: null };
export function propostaDe(json: unknown): Proposta {
  const o = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;
  return {
    validadeDias: typeof o.validadeDias === "number" && Number.isInteger(o.validadeDias) && o.validadeDias > 0 && o.validadeDias <= 365 ? o.validadeDias : PROPOSTA_PADRAO.validadeDias,
    prazo: typeof o.prazo === "string" && o.prazo.trim() ? o.prazo.trim().slice(0, 200) : null,
    condicoes: typeof o.condicoes === "string" && o.condicoes.trim() ? o.condicoes.trim().slice(0, 2000) : null,
  };
}
export const propostaSchema = z.object({
  validadeDias: z.coerce.number({ invalid_type_error: "De 1 a 365 dias." }).int("De 1 a 365 dias.").min(1, "De 1 a 365 dias.").max(365, "De 1 a 365 dias."),
  prazo: texto(200),
  condicoes: texto(2000),
});

// ---------------------------------------------------------------------------------------------------------------
// Ata e saldo

export interface SaldoLinha { id: string; quantidade: number; consumido: number; saldo: number; preco: number | null; valorSaldo: number | null; percentualUsado: number }

/**
 * O saldo de cada linha: a quantidade menos o consumido nos pedidos. O preço é o final (da ata) ou, sem ele, o da
 * proposta. `percentualUsado` de 0 a 1.
 */
export function saldoDasLinhas(linhas: { id: string; quantidade: number; precoFinal: number | null; precoProposta: number | null }[], consumo: Map<string, number>): SaldoLinha[] {
  return linhas.map((l) => {
    const consumido = Math.round((consumo.get(l.id) ?? 0) * 1000) / 1000;
    const saldo = Math.round((l.quantidade - consumido) * 1000) / 1000;
    const preco = l.precoFinal ?? l.precoProposta;
    return {
      id: l.id, quantidade: l.quantidade, consumido, saldo, preco,
      valorSaldo: preco == null ? null : centavos(Math.max(saldo, 0) * preco),
      percentualUsado: l.quantidade > 0 ? Math.min(consumido / l.quantidade, 1) : 0,
    };
  });
}

/** A linha com 80% ou mais consumido: o saldo está acabando */
export const SALDO_BAIXO = 0.8;

/**
 * O valor final da disputa repartido pelas linhas na mesma proporção da proposta (o fator), em centavos. Cada preço
 * é arredondado PARA BAIXO: a proposta readequada nunca passa do lance ganho (arredondar ao mais próximo somava
 * centavos a mais em cada unidade e o total passava do lance). A pessoa confere e ajusta linha a linha.
 */
export function repartirValorFinal(valorFinal: number, linhas: { id: string; quantidade: number; preco: number | null }[]): Map<string, number> {
  const total = linhas.reduce((s, l) => s + (l.preco == null ? 0 : l.preco * l.quantidade), 0);
  const r = new Map<string, number>();
  if (!total || valorFinal <= 0) return r;
  const fator = valorFinal / total;
  // o 1e-6 evita que 60.99 vire 60.98 por erro de ponto flutuante (60.99 * 100 = 6098.999…)
  for (const l of linhas) if (l.preco != null) r.set(l.id, Math.floor(l.preco * fator * 100 + 1e-6) / 100);
  return r;
}

export const ataSchema = z.object({
  ataNumero: z.string({ required_error: "Informe o número da ata." }).trim().min(1, "Informe o número da ata.").max(60, "Até 60 caracteres."),
  /** "AAAA-MM-DD" */
  ataAssinadaEm: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida. Confira o dia, o mês e o ano.").optional().nullable().or(z.literal("")).transform((v) => v || null),
  ataValidaAte: z.string({ required_error: "Informe a validade." }).trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a validade."),
}).superRefine((d, ctx) => {
  if (d.ataAssinadaEm && d.ataAssinadaEm > d.ataValidaAte) ctx.addIssue({ code: "custom", path: ["ataValidaAte"], message: "A validade vem depois da assinatura." });
});

export const pedidoSchema = z.object({
  numero: z.string({ required_error: "Informe o número." }).trim().min(1, "Informe o número.").max(60, "Até 60 caracteres."),
  data: z.string({ required_error: "Informe a data." }).trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data."),
  observacao: texto(500),
  itens: z.array(z.object({ itemId: z.string().min(1), quantidade: decimal(3) })).max(500),
}).transform((d) => ({ ...d, itens: d.itens.filter((i): i is { itemId: string; quantidade: number } => i.quantidade != null && i.quantidade > 0) }))
  .superRefine((d, ctx) => { if (!d.itens.length) ctx.addIssue({ code: "custom", path: ["itens"], message: "Informe a quantidade de ao menos um item." }); });

export const lanceSchema = z.object({
  valor: decimal(2, "Informe o valor.").refine((n) => n == null || n > 0, "Maior que zero."),
  nosso: z.boolean().optional().default(true),
  licitante: texto(200),
  observacao: texto(300),
});

/**
 * O valor com que a disputa terminou para nós: o nosso menor lance. Sem lance nosso, null (vale a proposta gravada).
 * É o que o "Encerrar" sugere na licitação ganha e o que se reparte nas linhas para o saldo da ata.
 */
export function valorFinalDosLances(lances: { valor: number; nosso: boolean }[]): number | null {
  const nossos = lances.filter((x) => x.nosso && Number.isFinite(x.valor) && x.valor > 0).map((x) => x.valor);
  return nossos.length ? Math.min(...nossos) : null;
}

/** O valor final ganho ainda não foi repartido nas linhas: o saldo da ata segue com os preços da planilha */
export function valorFinalPorRepartir(d: { etapa: string; valorProposta: number | null; totalProposta: number; itens: { precoFinal: number | null }[] }): boolean {
  if (d.etapa !== "GANHA" || d.valorProposta == null || !d.itens.length || d.totalProposta <= 0) return false;
  if (d.itens.some((i) => i.precoFinal != null)) return false;
  return Math.abs(d.valorProposta - d.totalProposta) >= 0.01;
}
