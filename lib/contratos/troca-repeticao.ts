/**
 * Contrato que troca de "Repetir a cada" no meio da vigência (mensal → trimestral, trimestral → mensal). As cobranças saem
 * numa grade contada do início do contrato: trocar só a grade deixava o mês entre a última cobrança feita e a próxima da
 * grade nova sem cobrança nenhuma (fevereiro e março pagos por mês, a trimestral só em maio: abril sumia), e cobrava de
 * novo o mês já pago (o trimestre jan–mar recebido, março outra vez por mês).
 *
 * Regras puras. O que cada cobrança cobre está na própria conta: o "Ref." da descrição ("01/2027", "jan–mar/2027"). Só
 * quando um intervalo é múltiplo do outro (mensal, bimestral, trimestral, semestral, anual); fora disso a grade vale como é.
 */
import { MESES_CURTOS, contratoCobraNaCompetencia, passoCobranca, repeticaoDoPasso, type Repeticao } from "@/lib/financeiro/contrato-previsao";

export type ContaDaTroca = {
  refAno: number | null; refMes: number | null; descricao: string | null; status: string; medicaoId: string | null; excluidaEm?: Date | null;
};
export type ContratoDaTroca = Repeticao & { dataInicio: Date; dataFim: Date | null };

const indice = (ano: number, mes: number) => ano * 12 + mes - 1;
const MES = MESES_CURTOS.join("|");
const PERIODO = new RegExp(`— Ref\\. (${MES})(?:/(\\d{4}))?–(${MES})/(\\d{4})$`);

/** Quantos meses a cobrança cobre, pelo "Ref." da descrição. null = sem "Ref." (descrição trocada à mão, conta antiga) */
export function mesesDoRef(descricao: string | null | undefined): number | null {
  const d = descricao?.trim() ?? "";
  if (/— Ref\. \d{2}\/\d{4}$/.test(d)) return 1;
  const p = PERIODO.exec(d);
  if (!p) return null;
  const fim = indice(Number(p[4]), MESES_CURTOS.indexOf(p[3]) + 1), ini = indice(Number(p[2] ?? p[4]), MESES_CURTOS.indexOf(p[1]) + 1);
  return fim >= ini ? fim - ini + 1 : null;
}

const combinam = (a: number, b: number) => a % b === 0 || b % a === 0;
/** A conta que já é cobrança: faturada, recebida, liberada… (a previsão pura e a cancelada não) */
const cobrada = (c: ContaDaTroca) => !c.excluidaEm && c.status !== "CANCELADO" && (c.medicaoId != null || c.status !== "PREVISTO");

/**
 * O que a troca deixou fora da grade, pelas contas do contrato:
 *  - `cobertos`: os meses da grade nova que uma cobrança mais longa já pagou (não cobram de novo) → a competência dela;
 *  - `avulsos`: as previsões do ritmo antigo entre a última cobrança feita e a próxima da grade (seguem cobrando) → os
 *    meses que cada uma cobre.
 * Sem troca, os dois vêm vazios. `comCanceladas`: as avulsas que a suspensão cancelou entram (a retomada as devolve).
 */
export function mesesDaTroca(c: ContratoDaTroca, contas: readonly ContaDaTroca[], o: { comCanceladas?: boolean } = {}): { cobertos: Map<number, number>; avulsos: Map<number, number> } {
  const passo = passoCobranca(c);
  const cobertos = new Map<number, number>(), avulsos = new Map<number, number>();
  const lidas = contas.flatMap((x) => {
    const meses = mesesDoRef(x.descricao);
    return x.refAno == null || x.refMes == null || x.excluidaEm || meses == null || !combinam(meses, passo) ? [] : [{ x, i: indice(x.refAno, x.refMes), meses }];
  });
  let cobradoAte = -1;
  for (const { x, i, meses } of lidas) {
    if (!cobrada(x)) continue;
    cobradoAte = Math.max(cobradoAte, i + meses - 1);
    if (meses > passo) for (let m = i + 1; m < i + meses; m++) cobertos.set(m, i);
  }
  if (cobradoAte < 0) return { cobertos, avulsos };
  const naGrade = (i: number, p?: number) => contratoCobraNaCompetencia(c.dataInicio, c.dataFim, Math.floor(i / 12), (i % 12) + 1, p);
  let proxima = cobradoAte + 1;
  while (proxima <= cobradoAte + passo && !naGrade(proxima, passo)) proxima++;
  for (const { x, i, meses } of lidas) {
    if (!cobrada(x) && (x.status === "PREVISTO" || o.comCanceladas) && meses < passo && i > cobradoAte && i + meses <= proxima && naGrade(i)) avulsos.set(i, meses);
  }
  return { cobertos, avulsos };
}

/**
 * O contrato como ele cobra NESTA competência: no mês avulso, com a repetição de antes (a fatura diz "04/2027", e não
 * "abr–jun/2027"); no mês já coberto, null. Fora da troca, o próprio contrato.
 */
export function contratoNaCompetencia<T extends ContratoDaTroca>(c: T, contas: readonly ContaDaTroca[], ano: number, mes: number): T | null {
  const { cobertos, avulsos } = mesesDaTroca(c, contas);
  const i = indice(ano, mes);
  if (cobertos.has(i)) return null;
  const meses = avulsos.get(i);
  return meses ? { ...c, ...repeticaoDoPasso(meses) } : c;
}

/** A linha do Histórico do contrato: o que a troca fez com os meses do meio do caminho. null = nada a dizer */
export function textoDaTroca(cobertos: readonly number[], avulsos: readonly number[]): string | null {
  const nome = (i: number) => `${String((i % 12) + 1).padStart(2, "0")}/${Math.floor(i / 12)}`;
  const lista = (is: readonly number[]) => [...is].sort((a, b) => a - b).map(nome).join(", ");
  return [
    avulsos.length ? `${lista(avulsos)} ${avulsos.length === 1 ? "segue" : "seguem"} com a cobrança de antes` : null,
    cobertos.length ? `${lista(cobertos)} já ${cobertos.length === 1 ? "está" : "estão"} numa cobrança feita e não ${cobertos.length === 1 ? "sai" : "saem"} de novo` : null,
  ].filter(Boolean).join("; ") || null;
}
