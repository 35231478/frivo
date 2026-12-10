/**
 * O que o filtro da lista de Contas a pagar busca antes de montar o where (P6): as contas de despesa de veículo. O
 * documento do veículo guarda o id da conta sem FK (lib/veiculos/despesas-server), então a origem "Despesa de
 * veículo" (e o "Lançamento manual", que a exclui) precisa dos ids. Só busca quando a origem pede.
 */
import { prisma } from "@/lib/prisma";
import type { ExtrasPagar } from "@/lib/listas/filtros";
import { origemPedeVeiculo } from "@/lib/financeiro/lista-pagar";

export async function extrasDoFiltroPagar(empresaId: string, sp: { origem?: string }): Promise<ExtrasPagar> {
  if (!origemPedeVeiculo(sp.origem)) return {};
  const docs = await prisma.veiculoDocumento.findMany({
    where: { veiculo: { empresaId }, contaPagarId: { not: null } }, select: { contaPagarId: true },
  });
  return { idsVeiculo: [...new Set(docs.map((d) => d.contaPagarId!))] };
}
