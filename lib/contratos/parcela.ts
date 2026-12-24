/**
 * Contratos PR3 (como no CA) — regras puras, sem banco. Tudo derivado, nada digitado:
 *  - "Parcela X de N": a cobrança da competência é a X-ésima do contrato desde o início (no passo da periodicidade); N é o
 *    número de cobranças da vigência (a mesma conta do valor total). Sem fim (indeterminado), só "Parcela X";
 *  - o histórico das cobranças por ano (o ano da competência; sem competência, o do vencimento);
 *  - o último reajuste aplicado (o dispensado não muda valor).
 */
import { passoCobranca } from "@/lib/financeiro/contrato-previsao";
import { mesesDaVigencia } from "@/lib/contratos/renovacao";
import { recebidoDaConta, saldoDaConta } from "@/lib/financeiro/parcelas";

type Data = Date | string;
const chave = (d: Data) => (typeof d === "string" ? d : d.toISOString()).slice(0, 10);

export type VigenciaContrato = { dataInicio: Data; dataFim: Data | null; periodicidade: string | null; intervaloMeses?: number | null };

/** A parcela da competência (ano, mês 1–12) no contrato. null = antes do início ou depois do fim */
export function parcelaDoContrato(c: VigenciaContrato, ano: number, mes: number): { numero: number; total: number | null } | null {
  const [ai, mi] = chave(c.dataInicio).split("-").map(Number);
  const desde = (ano - ai) * 12 + (mes - mi);
  if (desde < 0) return null;
  const passo = passoCobranca(c);
  const numero = Math.floor(desde / passo) + 1;
  const meses = mesesDaVigencia(chave(c.dataInicio), c.dataFim ? chave(c.dataFim) : null);
  const total = meses == null ? null : Math.ceil(meses / passo);
  if (total != null && numero > total) return null;
  return { numero, total };
}

export const textoParcela = (p: { numero: number; total: number | null }) => (p.total ? `Parcela ${p.numero} de ${p.total}` : `Parcela ${p.numero}`);

export type CobrancaDoAno = { valor: unknown; valorRecebido?: unknown; status: string; refAno?: number | null; dataVencimento: Data | null;
  /** Conta renegociada: o que entrou dela pela conta nova e o que ainda falta lá */
  renegociado?: { recebido: number; aberto: number };
};
export type ResumoAno = { ano: number; cobrancas: number; valor: number; recebido: number; aReceber: number };

const r2 = (n: number) => Math.round(n * 100) / 100;

/** As cobranças por ano, do mais recente ao mais antigo: quantas, quanto, quanto entrou e quanto falta */
export function cobrancasPorAno(xs: CobrancaDoAno[]): ResumoAno[] {
  const porAno = new Map<number, ResumoAno>();
  for (const c of xs) {
    const ano = c.refAno ?? (c.dataVencimento ? Number(chave(c.dataVencimento).slice(0, 4)) : null);
    if (ano == null) continue;
    const a = porAno.get(ano) ?? { ano, cobrancas: 0, valor: 0, recebido: 0, aReceber: 0 };
    a.cobrancas++;
    a.valor = r2(a.valor + Number(c.valor));
    a.recebido = r2(a.recebido + recebidoDaConta(c) + (c.renegociado?.recebido ?? 0));
    a.aReceber = r2(a.aReceber + saldoDaConta(c) + (c.renegociado?.aberto ?? 0));
    porAno.set(ano, a);
  }
  return [...porAno.values()].sort((a, b) => b.ano - a.ano);
}

/** O último reajuste APLICADO (o mais recente pela data); o dispensado e o desfeito (CO-06) não contam */
export function ultimoReajuste<T extends { data: Data; situacao?: string | null; desfeitoEm?: Data | null }>(reajustes: T[]): T | null {
  return reajustes
    .filter((r) => (r.situacao ?? "APLICADO") === "APLICADO" && !r.desfeitoEm)
    .reduce<T | null>((ult, r) => (!ult || chave(r.data) > chave(ult.data) ? r : ult), null);
}
