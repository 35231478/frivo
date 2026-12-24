import { prisma } from "@/lib/prisma";
import { AVISO_REVISAO_KM } from "@/lib/veiculos/revisao-aviso";

/** Os veículos a até AVISO_REVISAO_KM da revisão (sem ter chegado nela): o Prisma não compara uma coluna com a conta de outra */
export async function veiculosPertoDaRevisao(empresaId: string): Promise<string[]> {
  const linhas = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM veiculos WHERE empresa_id = ${empresaId}
      AND quilometragem_atual < proxima_revisao_km AND quilometragem_atual >= proxima_revisao_km - ${AVISO_REVISAO_KM}`;
  return linhas.map((l) => l.id);
}
