/** A troca de repetição no meio da vigência, com as contas do banco. Regras em lib/contratos/troca-repeticao. */
import type { Prisma, PrismaClient } from "@prisma/client";
import { passoCobranca } from "@/lib/financeiro/contrato-previsao";
import { contratoNaCompetencia, type ContaDaTroca, type ContratoDaTroca } from "@/lib/contratos/troca-repeticao";

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * As contas que dizem se houve troca. O contrato mensal só precisa das cobranças de mais de um mês ("jan–mar/2027"), que
 * quase nenhum tem: a empresa com centenas de contratos mensais não lê o ano inteiro de cada um.
 */
export async function contasDaTroca(db: Db, contratos: readonly (ContratoDaTroca & { id: string })[]): Promise<Map<string, ContaDaTroca[]>> {
  const saida = new Map<string, ContaDaTroca[]>();
  const mensais = contratos.filter((c) => passoCobranca(c) === 1).map((c) => c.id);
  const outros = contratos.filter((c) => passoCobranca(c) > 1).map((c) => c.id);
  if (!mensais.length && !outros.length) return saida;
  // sem-empresa: só as contas dos contratos recebidos, conferidos por quem chama
  const contas = await db.contaReceber.findMany({
    where: {
      refAno: { not: null }, refMes: { not: null }, excluidaEm: null,
      OR: [...(outros.length ? [{ contratoId: { in: outros } }] : []), ...(mensais.length ? [{ contratoId: { in: mensais }, descricao: { contains: "–" } }] : [])],
    },
    select: { contratoId: true, refAno: true, refMes: true, descricao: true, status: true, medicaoId: true },
  });
  for (const { contratoId, ...c } of contas) saida.set(contratoId!, [...(saida.get(contratoId!) ?? []), c]);
  return saida;
}

/** Os contratos como eles cobram na competência (mês avulso com a repetição de antes; mês já coberto fica fora) */
export async function contratosNaCompetencia<T extends ContratoDaTroca & { id: string }>(db: Db, contratos: readonly T[], ano: number, mes: number): Promise<T[]> {
  const contas = await contasDaTroca(db, contratos);
  return contratos.flatMap((c) => contratoNaCompetencia(c, contas.get(c.id) ?? [], ano, mes) ?? []);
}
