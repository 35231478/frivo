/** Os centros de custo da empresa, já na ordem do código (regra em centros-custo.ts) */
import { prisma } from "@/lib/prisma";
import type { Db } from "@/lib/financeiro/movimentos-server";
import { ordenarPorCodigo } from "@/lib/financeiro/centros-custo";

export async function centrosDaEmpresa(empresaId: string, db: Pick<Db, "centroCusto"> = prisma, o: { soAtivos?: boolean } = {}) {
  return ordenarPorCodigo(await db.centroCusto.findMany({
    where: { empresaId, ...(o.soAtivos && { ativo: true }) }, select: { id: true, nome: true, codigo: true, ativo: true }, orderBy: { nome: "asc" },
  }));
}
