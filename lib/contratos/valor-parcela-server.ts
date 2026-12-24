/** FX-11: o valor da parcela prevista do contrato, que a fatura cobra e o cancelamento devolve. Regra em lib/contratos/valor-contrato. */
import type { Prisma, PrismaClient } from "@prisma/client";
import { valorProprioDaParcela } from "@/lib/contratos/valor-contrato";
import { desdeDoReajuste } from "@/lib/contratos/reajuste";
import { partesBR } from "@/lib/fuso";

type Db = PrismaClient | Prisma.TransactionClient;

/** O valor da parcela prevista de cada contrato na competência (a que a fatura do mês cobra). Sem previsão, fica fora. */
export async function valoresPrevistos(db: Db, contratoIds: string[], ano: number, mes: number): Promise<Map<string, number>> {
  if (!contratoIds.length) return new Map();
  const previstas = await db.contaReceber.findMany({
    where: { contratoId: { in: contratoIds }, refAno: ano, refMes: mes, status: "PREVISTO", medicaoId: null, excluidaEm: null, valor: { gt: 0 } },
    select: { contratoId: true, valor: true },
  });
  return new Map(previstas.map((p) => [p.contratoId!, Number(p.valor)]));
}

/**
 * O valor que a competência cobra de cada contrato: a parcela prevista; já cobrada, o valor combinado só para ela; sem
 * isso, o do contrato naquele mês (o reajuste de janeiro não muda dezembro). O mesmo número do Faturar o mês.
 */
export async function valoresDaCompetencia(db: Db, contratos: readonly { id: string; valorMensal: unknown }[], ano: number, mes: number): Promise<Map<string, number>> {
  const cobram = contratos.filter((c) => Number(c.valorMensal ?? 0) > 0), ids = cobram.map((c) => c.id);
  const [previstos, vigente, contas] = await Promise.all([
    valoresPrevistos(db, ids, ano, mes), valoresVigentes(db, cobram),
    ids.length ? db.contaReceber.findMany({
      where: { contratoId: { in: ids }, refAno: ano, refMes: mes },
      select: { contratoId: true, eventos: { where: { tipo: "EDITADA" }, orderBy: [{ criadoEm: "desc" }, { id: "desc" }], select: { detalhe: true } } },
    }) : [],
  ]);
  const proprios = new Map(contas.map((c) => [c.contratoId!, valorProprioDaParcela(c.eventos.map((e) => e.detalhe))]));
  return new Map(contratos.map((c) => [c.id, Number(c.valorMensal ?? 0) > 0 ? previstos.get(c.id) ?? proprios.get(c.id) ?? vigente(c.id, ano, mes) : 0]));
}

/** O valor próprio da parcela (combinado só para ela), lido da linha do tempo da conta. null = segue o contrato */
export async function valorProprioDaConta(db: Db, contaReceberId: string): Promise<number | null> {
  const ev = await db.contaReceberEvento.findMany({ where: { contaReceberId, tipo: "EDITADA" }, orderBy: [{ criadoEm: "desc" }, { id: "desc" }], select: { detalhe: true } });
  return valorProprioDaParcela(ev.map((e) => e.detalhe));
}

/**
 * O valor do contrato EM CADA competência: `vigente(id, ano, mes)`, em reais. O reajuste aplicado em dezembro para
 * janeiro já muda o contrato, mas dezembro ainda é do valor antigo: antes da 1ª cobrança do reajuste vale o valor
 * anterior dele. Usado onde não há parcela prevista para dizer o valor (previsão nova ou que volta, fatura cancelada).
 * Valor mudado à mão depois do reajuste: a corrente se quebra e vale o do contrato, como sempre.
 */
export async function valoresVigentes(db: Db, contratos: readonly { id: string; valorMensal: unknown }[]): Promise<(id: string, ano: number, mes: number) => number> {
  const atual = new Map(contratos.map((c) => [c.id, Number(c.valorMensal ?? 0)]));
  const reajustes = contratos.length ? await db.reajusteContrato.findMany({
    where: { contratoId: { in: contratos.map((c) => c.id) }, situacao: "APLICADO", desfeitoEm: null, anoReferencia: { not: null }, mesReferencia: { not: null } },
    select: { contratoId: true, anoReferencia: true, mesReferencia: true, valorAnterior: true, valorNovo: true, data: true, contrato: { select: { periodicidade: true, intervaloMeses: true, nfseReferencia: true } } },
    orderBy: [{ data: "desc" }, { criadoEm: "desc" }],
  }) : [];
  const centavos = (v: unknown) => Math.round(Number(v) * 100);
  return (id, ano, mes) => {
    let valor = atual.get(id) ?? 0;
    for (const r of reajustes) {
      if (r.contratoId !== id) continue;
      if (centavos(r.valorNovo) !== centavos(valor)) break;
      const p = partesBR(r.data);
      const desde = desdeDoReajuste(r.contrato, { ano: r.anoReferencia!, mes: r.mesReferencia! }, { ano: p.ano, mes: p.mes + 1 });
      if (ano * 12 + mes >= desde.ano * 12 + desde.mes) break;
      valor = Number(r.valorAnterior);
    }
    return valor;
  };
}
