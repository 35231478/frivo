/**
 * O adiantamento de salário ("vale" só no código; na tela, sempre o nome inteiro) na folha do mês: regras puras, sem Prisma (o servidor é vales-server.ts).
 *
 * O vale é uma conta a pagar da categoria Adiantamento Salarial. A folha desconta dele, no mês do vale ou em N meses:
 *  - o previsto de cada mês é o valor dividido, e o último leva o centavo;
 *  - o que não coube em um mês (vale maior que o valor a pagar, ou mês que não foi gerado) passa para o seguinte;
 *  - salário mais vale dão o salário: o vale sai do que falta pagar, nunca do valor da folha.
 */
import { competenciaAnterior } from "@/lib/folha/calculo";

const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);
const reais = (c: number) => c / 100;

export const MAX_MESES_VALE = 12;
export const CATEGORIA_VALE = "Adiantamento Salarial";

export interface ValeVivo {
  id: string;
  colaboradorId: string;
  /** O dia do vale ("AAAA-MM-DD") */
  data: string;
  valor: number;
  /** O primeiro mês que desconta ("AAAA-MM") e em quantos meses */
  competencia: string;
  meses: number;
  /** O que cada mês gerado já descontou */
  descontos: readonly { competencia: string; valor: number }[];
}

const mesesEntre = (de: string, ate: string) => {
  const n = (c: string) => { const [a, m] = c.split("-").map(Number); return a * 12 + m; };
  return n(ate) - n(de);
};

/** O previsto de cada mês: 1.000,00 em 3 = 333,33 + 333,34 + 333,33 (a soma até o mês é sempre a do valor) */
export function parcelasDoVale(v: Pick<ValeVivo, "valor" | "competencia" | "meses">): { competencia: string; valor: number }[] {
  const ate = (k: number) => Math.round((cent(v.valor) * k) / v.meses);
  return Array.from({ length: v.meses }, (_, k) => ({ competencia: competenciaAnterior(v.competencia, -k), valor: reais(ate(k + 1) - ate(k)) }));
}

const descontadoFora = (v: ValeVivo, competencia: string) => v.descontos.filter((d) => d.competencia !== competencia).reduce((s, d) => s + cent(d.valor), 0);

/** O que o vale tem a descontar no mês: o previsto até ele, menos o que os outros meses já descontaram */
export function devidoNoMes(v: ValeVivo, competencia: string): number {
  const k = Math.min(v.meses, mesesEntre(v.competencia, competencia) + 1);
  if (k <= 0) return 0;
  return reais(Math.max(0, Math.round((cent(v.valor) * k) / v.meses) - descontadoFora(v, competencia)));
}

/** O que ainda falta descontar do vale, em todos os meses */
export const faltaDescontar = (v: ValeVivo): number => reais(Math.max(0, cent(v.valor) - v.descontos.reduce((s, d) => s + cent(d.valor), 0)));

export interface ValeNoMes { id: string; data: string; valorVale: number; /** Previsto para o mês */ devido: number; /** O que a folha do mês desconta */ desconto: number }

/** Divide o que cabe no mês entre os vales da pessoa, do mais antigo ao mais novo */
export function descontarVales(vales: readonly ValeVivo[], competencia: string, cabe: number): ValeNoMes[] {
  let resta = Math.max(0, cent(cabe));
  return [...vales].sort((a, b) => a.data.localeCompare(b.data) || a.id.localeCompare(b.id)).flatMap((v) => {
    const devido = devidoNoMes(v, competencia);
    if (!cent(devido)) return [];
    const desconto = Math.min(resta, cent(devido));
    resta -= desconto;
    return [{ id: v.id, data: v.data, valorVale: v.valor, devido, desconto: reais(desconto) }];
  });
}

/** O mês já gerado: o que foi descontado nele */
export const valesGerados = (vales: readonly ValeVivo[], competencia: string): ValeNoMes[] => vales.flatMap((v) => {
  const d = v.descontos.find((x) => x.competencia === competencia);
  return d && cent(d.valor) ? [{ id: v.id, data: v.data, valorVale: v.valor, devido: d.valor, desconto: d.valor }] : [];
});

export const somaDosVales = (vs: readonly ValeNoMes[]) => reais(vs.reduce((s, v) => s + cent(v.desconto), 0));
/** O que não coube no mês e passa para o seguinte */
export const sobraDosVales = (vs: readonly ValeNoMes[]) => reais(vs.reduce((s, v) => s + cent(v.devido) - cent(v.desconto), 0));

/** A competência da conta do vale: o dia dele, dentro do primeiro mês que desconta (o vale e o salário somam o mesmo mês) */
export function competenciaDaConta(data: string, competencia: string): string {
  const mes = data.slice(0, 7);
  if (mes === competencia) return data;
  if (mes < competencia) return `${competencia}-01`;
  const [a, m] = competencia.split("-").map(Number);
  return `${competencia}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, "0")}`;
}
