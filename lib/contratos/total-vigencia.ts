/**
 * O valor total do contrato é a soma das cobranças reais da vigência: a já feita pelo valor dela e a que ainda vai sair pelo
 * valor de agora. Multiplicar os meses pelo valor novo contava os meses antigos com o reajuste. Puro (sem banco): a
 * ficha, a edição e a renovação da ART leem daqui.
 */
import { competenciasDoContrato, passoCobranca, type Repeticao } from "@/lib/financeiro/contrato-previsao";

/**
 * Um mês do contrato, pelo índice ano × 12 + mês − 1:
 *  - COBRADA: a conta que já é cobrança; vale o valor dela, dentro ou fora da vigência de agora;
 *  - PREVISTA: a parcela aberta; vale o valor dela, e acompanha o contrato quando ele muda;
 *  - SEM_COBRANCA: cancelada, excluída ou já coberta por uma cobrança mais longa;
 *  - SEM_CONTA: mês passado sem conta no Frivo (contrato trazido de outro sistema): o valor do contrato naquele mês.
 */
export type ParcelaDoTotal = { i: number | null; valor: number; tipo: "COBRADA" | "PREVISTA" | "SEM_COBRANCA" | "SEM_CONTA" };
export type ContratoDoTotal = Repeticao & { dataInicio: string; dataFim: string | null; valor: number | null };

export const indiceDoMes = (ano: number, mes: number) => ano * 12 + mes - 1;
const centavos = (v: number) => Math.round(v * 100);

/** `gravado` = o contrato como está salvo, na edição: o que mudou nele alcança as parcelas abertas deste mês em diante */
export function totalDasCobrancas(c: ContratoDoTotal, parcelas: readonly ParcelaDoTotal[], hoje: number, gravado: ContratoDoTotal = c): number | null {
  const inicio = c.dataInicio.slice(0, 10), fim = c.dataFim?.slice(0, 10) || null;
  if (c.valor == null || !fim || fim < inicio) return null;
  const valor = centavos(c.valor);
  const dia = (d: string) => new Date(`${d}T00:00:00Z`);
  const daGrade = competenciasDoContrato(dia(inicio), dia(fim), undefined, passoCobranca(c)).map((x) => indiceDoMes(x.ano, x.mes));
  // Início e fim no mesmo dia: uma cobrança (a mesma regra dos meses da vigência)
  const grade = new Set(daGrade.length ? daGrade : [indiceDoMes(Number(inicio.slice(0, 4)), Number(inicio.slice(5, 7)))]);
  const mudouValor = gravado.valor == null || centavos(gravado.valor) !== valor;
  const mudouVigencia = passoCobranca(gravado) !== passoCobranca(c) || gravado.dataInicio.slice(0, 10) !== inicio || (gravado.dataFim?.slice(0, 10) || null) !== fim;
  let total = 0;
  for (const p of parcelas) {
    if (p.i != null && p.tipo !== "COBRADA" && p.tipo !== "PREVISTA") {
      if (p.tipo === "SEM_CONTA" && grade.delete(p.i)) total += centavos(p.valor);
      else if (p.tipo === "SEM_COBRANCA") grade.delete(p.i);
      continue;
    }
    const naGrade = p.i != null && grade.delete(p.i);
    if (p.tipo === "COBRADA") total += centavos(p.valor);
    else if (naGrade || !mudouVigencia) total += mudouValor && p.i != null && p.i >= hoje ? valor : centavos(p.valor);
  }
  return (total + grade.size * valor) / 100;
}
