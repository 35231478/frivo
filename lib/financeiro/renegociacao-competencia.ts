/**
 * A competência da conta renegociada (regras puras, sem Prisma). Decisão de 23/12/2026, como no Conta Azul: ao
 * renegociar, o que falta receber passa a contar na data da renegociação; o que já tinha entrado fica no mês original.
 *
 *  - Mês já fechado não muda: se o pacote do mês da cobrança original já foi para o contador, a competência original
 *    fica (`competenciaRenegociacao` vazia) e a resposta traz a linha que a tela mostra.
 *  - As renegociações de antes da regra também têm a coluna vazia: continuam no mês original.
 *  - Renegociada de novo: o valor segue para a data da última renegociação, na proporção das parcelas renegociadas.
 *
 * Só a data muda. O total, a categoria, o centro, o cliente e a origem são os da cobrança original; juros, multa e
 * desconto da renegociação continuam em linhas próprias (encargos-baixa.ts). As vendas (Vendas por cliente e por
 * vendedor, Gráfico de vendas) ficam na data da venda: renegociar muda a cobrança, não a venda.
 */
const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);

/** Uma cobrança na cadeia das renegociações */
export interface CobrancaDaCadeia {
  id: string;
  /** O lançamento da parcela; sem ele, a conta é o lançamento */
  lancamentoId: string | null;
  status: string;
  valor: unknown;
  valorRecebido: unknown;
  /** A conta nova (o lançamento) para onde o saldo foi */
  renegociadaEmId: string | null;
  /** "AAAA-MM-DD": o dia para onde a competência foi; vazio = fica onde estava */
  competenciaRenegociacao: string | null;
}

/** Quanto do lançamento conta em outro dia: o que sai do dia original e para quais dias vai (em reais) */
export interface MudancaDeCompetencia { sai: number; partes: { dia: string; valor: number }[] }

/** Uma cadeia real tem 2 ou 3 renegociações; o teto só impede um laço se o dado estiver errado */
const MAX_CADEIA = 20;

/** Divide `total` (centavos) pelos pesos; a sobra do arredondamento fica na última parte com peso */
function dividir(total: number, pesos: number[]): number[] {
  const soma = pesos.reduce((s, p) => s + p, 0);
  if (soma <= 0) return pesos.map(() => 0);
  const partes = pesos.map((p) => Math.round((total * p) / soma));
  const ultima = pesos.reduce((k, p, i) => (p > 0 ? i : k), 0);
  partes[ultima] += total - partes.reduce((s, p) => s + p, 0);
  return partes;
}

/**
 * As mudanças por lançamento original. `renegociadas`: todas as cobranças renegociadas da empresa; `cobrancasDe`: as
 * cobranças de cada conta nova (ela mesma, à vista, ou as parcelas).
 */
export function mudancasDeCompetencia(renegociadas: readonly CobrancaDaCadeia[], cobrancasDe: ReadonlyMap<string, readonly CobrancaDaCadeia[]>): Map<string, MudancaDeCompetencia> {
  const novas = new Set(renegociadas.flatMap((c) => (c.renegociadaEmId ? [c.renegociadaEmId] : [])));
  const porLancamento = new Map<string, Map<string, number>>();

  const seguir = (c: CobrancaDaCadeia, valor: number, diaAtual: string | null, nivel: number, somar: (dia: string, v: number) => void) => {
    const dia = c.competenciaRenegociacao ?? diaAtual;
    const cobrancas = (c.renegociadaEmId && nivel < MAX_CADEIA && cobrancasDe.get(c.renegociadaEmId)) || [];
    const seguintes = cobrancas.filter((x) => x.status === "RENEGOCIADO" && x.renegociadaEmId);
    if (!seguintes.length) { if (dia) somar(dia, valor); return; }
    const partes = dividir(valor, cobrancas.map((x) => cent(x.valor)));
    cobrancas.forEach((x, k) => {
      if (!seguintes.includes(x)) { if (dia) somar(dia, partes[k]); return; }
      // O que já tinha entrado nesta parcela fica no dia da renegociação dela; só o saldo segue adiante
      const [recebido, saldo] = dividir(partes[k], [cent(x.valorRecebido), Math.max(0, cent(x.valor) - cent(x.valorRecebido))]);
      if (dia && recebido) somar(dia, recebido);
      seguir(x, saldo, dia, nivel + 1, somar);
    });
  };

  for (const c of renegociadas) {
    const lancamento = c.lancamentoId ?? c.id;
    if (!c.renegociadaEmId || novas.has(lancamento)) continue; // a cobrança de uma renegociação é seguida pela original
    const saldo = cent(c.valor) - cent(c.valorRecebido);
    if (saldo <= 0) continue;
    seguir(c, saldo, null, 0, (dia, v) => {
      if (!v) return;
      const dias = porLancamento.get(lancamento) ?? new Map<string, number>();
      dias.set(dia, (dias.get(dia) ?? 0) + v);
      porLancamento.set(lancamento, dias);
    });
  }
  return new Map([...porLancamento].map(([id, dias]) => [id, {
    sai: [...dias.values()].reduce((s, v) => s + v, 0) / 100,
    partes: [...dias].sort(([a], [b]) => a.localeCompare(b)).map(([dia, v]) => ({ dia, valor: v / 100 })),
  }]));
}

/** "2026-11-05" ou "2026-11" → "11/2026" */
export const mesPorExtenso = (dia: string) => `${dia.slice(5, 7)}/${dia.slice(0, 4)}`;

/** O que aconteceu com a competência de cada cobrança renegociada, e a linha que a tela mostra (null = nada a avisar) */
export interface CompetenciaDaRenegociacao {
  /** "AAAA-MM-DD": a data da renegociação, a competência do que mudou */
  data: string;
  /** As cobranças que ficaram na competência original, e o mês fechado que segurou cada uma ("AAAA-MM") */
  mantidas: { id: string; numero: string; mes: string }[];
  aviso: string | null;
}

/** A linha única do aviso: quais cobranças ficam e em que mês */
export function avisoCompetenciaMantida(mantidas: readonly { numero: string; mes: string }[]): string | null {
  if (!mantidas.length) return null;
  const meses = [...new Set(mantidas.map((m) => m.mes))].sort().map(mesPorExtenso);
  if (meses.length === 1) return `Mês ${meses[0]} já fechado: a competência original fica.`;
  return `Meses já fechados (${meses.slice(0, 4).join(", ")}${meses.length > 4 ? ` e mais ${meses.length - 4}` : ""}): a competência original fica.`;
}
