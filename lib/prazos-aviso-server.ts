/** Os prazos de aviso da empresa no servidor (a regra pura está em lib/prazos-aviso). */
import { prisma } from "@/lib/prisma";
import { prazosDaConfig, type PrazosAviso } from "@/lib/prazos-aviso";

export async function prazosAvisoDaEmpresa(empresaId: string): Promise<PrazosAviso> {
  const c = await prisma.configuracao.findUnique({
    where: { empresaId },
    select: { garantiaEquipamentoAvisoDias: true, foraDaFaixaDias: true, garantiaObraAvisoDias: true },
  });
  return prazosDaConfig(c);
}
