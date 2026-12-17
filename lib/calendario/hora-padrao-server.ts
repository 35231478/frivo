/**
 * A hora padrão da agenda da empresa (Configuracao.agendaHoraPadrao; sem configuração, a de fábrica), para os geradores
 * de OS (cronograma do PMOC, obra e plano de visitas) e as rotas. Lê no cliente/transação que vier.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { horaPadraoAgenda } from "@/lib/calendario/hora-padrao";

type Db = Prisma.TransactionClient | typeof prisma;

export async function horaPadraoDaEmpresa(empresaId: string, db: Db = prisma): Promise<string> {
  const c = await db.configuracao.findUnique({ where: { empresaId }, select: { agendaHoraPadrao: true } });
  return horaPadraoAgenda(c?.agendaHoraPadrao);
}
