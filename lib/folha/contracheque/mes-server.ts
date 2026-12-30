/** Os contracheques já importados do mês, para a conta da folha. Quem chama já conferiu "Financeiro › Custo de pessoal" */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { Rubrica } from "@/lib/folha/contracheque/rubricas";
import type { ContrachequeDaFoto } from "@/lib/folha/financeiro";

export async function contrachequesDoMes(empresaId: string, competencia: string, db: Prisma.TransactionClient = prisma): Promise<Map<string, ContrachequeDaFoto>> {
  const cs = await db.folhaContracheque.findMany({
    where: { empresaId, competencia }, select: { id: true, colaboradorId: true, vencimentos: true, descontos: true, liquido: true, fgts: true, rubricas: true },
  });
  return new Map(cs.map((c) => [c.colaboradorId, {
    id: c.id, vencimentos: Number(c.vencimentos), descontos: Number(c.descontos), liquido: Number(c.liquido), fgts: c.fgts === null ? null : Number(c.fgts),
    rubricas: c.rubricas as unknown as Rubrica[],
  }]));
}
