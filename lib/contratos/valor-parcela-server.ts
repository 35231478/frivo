/** FX-11: o valor da parcela prevista do contrato, que a fatura cobra e o cancelamento devolve. Regra em lib/contratos/valor-contrato. */
import type { Prisma, PrismaClient } from "@prisma/client";
import { valorProprioDaParcela } from "@/lib/contratos/valor-contrato";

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

/** O valor próprio da parcela (combinado só para ela), lido da linha do tempo da conta. null = segue o contrato */
export async function valorProprioDaConta(db: Db, contaReceberId: string): Promise<number | null> {
  const ev = await db.contaReceberEvento.findMany({ where: { contaReceberId, tipo: "EDITADA" }, orderBy: [{ criadoEm: "desc" }, { id: "desc" }], select: { detalhe: true } });
  return valorProprioDaParcela(ev.map((e) => e.detalhe));
}
