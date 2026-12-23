/**
 * Fase 8 — QUANTO CUSTA CADA EMPRESA: a conta, sem banco.
 *
 * Entra o que foi medido no mês: cada item de custo (lib/custos/itens.ts) com as suas PARTES, e cada parte é uma
 * quantidade de um PREÇO (a Frivo IA tem quatro partes: tokens de entrada, de saída, de leitura e de escrita do
 * cache; o armazenamento tem uma: GB). Entram também os preços que o dono do Frivo cadastrou (sem fonte = null,
 * "A definir") e a cotação do dólar (também cadastrada; null = a definir). Sai o custo por item, o total em reais, a
 * margem sobre a mensalidade e o aviso quando o custo passa da parte da mensalidade que o dono escolheu.
 *
 * Regra de honestidade: item usado com preço "A definir" NÃO vira zero. O total diz "pelo menos" (parcial) e a tela
 * mostra o que falta. Preço em dólar sem a cotação fica em dólar, fora do total em reais.
 */

export type Moeda = "BRL" | "USD";

export interface Preco {
  /** Preço por `porUnidades` unidades, na moeda do preço. null = A definir */
  valor: number | null;
  moeda: Moeda;
  /** O preço vale para quantas unidades (tokens: 1.000.000; GB, e-mail, nota: 1) */
  porUnidades: number;
}

export interface Parte { preco: string; quantidade: number }

export interface Medida {
  item: string;
  /** O número que a tela mostra (usos, leituras, GB, e-mails, notas). null = não dá para medir */
  quantidade: number | null;
  /** Fora do custo do Frivo: "empresa" = a conta do serviço é da própria empresa; "gratis" = sem serviço pago */
  fora?: "empresa" | "gratis";
  /** O que entra na conta: quantidade de cada preço */
  partes: Parte[];
}

export interface LinhaCusto {
  item: string;
  quantidade: number | null;
  /** Custo em reais; null = não dá para somar (preço ou cotação a definir, ou sem medida) */
  reais: number | null;
  /** O custo em dólar, quando os preços são em dólar (aparece mesmo sem a cotação) */
  dolares: number | null;
  /** Por que não entrou no total */
  falta?: "preco" | "cotacao" | "medida";
  fora?: "empresa" | "gratis";
}

export interface ResultadoCusto {
  linhas: LinhaCusto[];
  /** Soma do que tem preço (em reais) */
  totalReais: number;
  /** Algum item usado ficou fora do total (preço ou cotação a definir): o total é "pelo menos" */
  parcial: boolean;
  /** O que tem preço em dólar, somado em dólar */
  totalDolares: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const r4 = (n: number) => Math.round(n * 10_000) / 10_000;

/** O custo do mês de uma empresa, item por item */
export function calcularCusto(medidas: Medida[], precos: Record<string, Preco | undefined>, cotacaoDolar: number | null): ResultadoCusto {
  const linhas: LinhaCusto[] = [];
  let totalReais = 0, totalDolares = 0, parcial = false;
  for (const m of medidas) {
    if (m.fora) { linhas.push({ item: m.item, quantidade: m.quantidade, reais: null, dolares: null, fora: m.fora }); continue; }
    if (m.quantidade === null) { linhas.push({ item: m.item, quantidade: null, reais: null, dolares: null, falta: "medida" }); continue; }
    const usado = m.partes.some((p) => p.quantidade > 0);
    let reais = 0, dolares = 0, semPreco = false, semCotacao = false;
    for (const parte of m.partes) {
      if (parte.quantidade === 0) continue;
      const p = precos[parte.preco];
      if (!p || p.valor === null) { semPreco = true; continue; }
      const valor = (parte.quantidade / p.porUnidades) * p.valor;
      if (p.moeda === "USD") {
        dolares += valor;
        if (cotacaoDolar === null) semCotacao = true; else reais += valor * cotacaoDolar;
      } else reais += valor;
    }
    totalDolares += dolares;
    if (semPreco) {
      linhas.push({ item: m.item, quantidade: m.quantidade, reais: null, dolares: dolares ? r4(dolares) : null, falta: "preco" });
      if (usado) parcial = true;
      continue;
    }
    if (semCotacao) {
      linhas.push({ item: m.item, quantidade: m.quantidade, reais: null, dolares: r4(dolares), falta: "cotacao" });
      parcial = true;
      continue;
    }
    totalReais += reais;
    linhas.push({ item: m.item, quantidade: m.quantidade, reais: r2(reais), dolares: dolares ? r4(dolares) : null });
  }
  return { linhas, totalReais: r2(totalReais), parcial, totalDolares: r4(totalDolares) };
}

export interface Margem {
  /** Receita do mês em reais (a mensalidade contratada; teste, isenta ou sem assinatura = 0) */
  receita: number;
  custo: number;
  margem: number;
  /** Margem sobre a receita (0 a 1); null sem receita */
  margemPct: number | null;
  /** Parte da mensalidade que o custo usa (0 a 1+); null sem mensalidade de base */
  partePct: number | null;
  /**
   * Algum item usado está "A definir" (ou sem cotação): o custo é um piso, a margem é um teto e a parte da mensalidade
   * é um piso. A tela mostra "pelo menos" e "no máximo"; nada que esteja a definir entra como zero.
   */
  parcial: boolean;
  /** O custo passou da parte da mensalidade que o dono definiu */
  aviso: boolean;
}

/**
 * Margem e aviso.
 *  - `receita`: o que a empresa paga no mês (0 no teste, isenta ou sem assinatura);
 *  - `mensalidade`: a base do aviso. Quem paga: a própria mensalidade. No teste: o valor do plano (o que vai pagar),
 *    para o dono ver se o teste está caro. Isenta ou sem plano: null (sem base, sem aviso);
 *  - `limiteParte`: a parte da mensalidade (0 a 1) a partir da qual o dono quer o aviso; null = ainda não definida;
 *  - `parcial`: o custo é só o que já tem preço (há item usado a definir). O aviso ainda vale quando o piso já passa.
 */
export function calcularMargem(receita: number, custo: number, mensalidade: number | null, limiteParte: number | null, parcial = false): Margem {
  const margem = r2(receita - custo);
  const base = mensalidade !== null && mensalidade > 0 ? mensalidade : null;
  const partePct = base !== null ? custo / base : null;
  const aviso = limiteParte !== null && base !== null && custo > base * limiteParte;
  return { receita: r2(receita), custo: r2(custo), margem, margemPct: receita > 0 ? margem / receita : null, partePct, aviso, parcial };
}

/** "2026-12" → o começo e o fim (exclusivo) do mês em Brasília, como instantes UTC (Brasília = UTC-3, sem horário de verão) */
export function limitesDoMes(mes: string): { de: Date; ate: Date } {
  const [a, m] = mes.split("-").map(Number);
  return { de: new Date(Date.UTC(a, m - 1, 1, 3)), ate: new Date(Date.UTC(m === 12 ? a + 1 : a, m === 12 ? 0 : m, 1, 3)) };
}

export const mesValido = (s: unknown): s is string => typeof s === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);

/** O mês de Brasília (AAAA-MM) de um instante */
export function mesDeBrasilia(agora: Date): string {
  const d = new Date(agora.getTime() - 3 * 3600_000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Os últimos `n` meses (AAAA-MM), do atual para trás */
export function ultimosMeses(agora: Date, n = 6): string[] {
  const [a, m] = mesDeBrasilia(agora).split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const t = a * 12 + (m - 1) - i;
    return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
  });
}
