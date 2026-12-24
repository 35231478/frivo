/**
 * As OS ainda por fazer que saem com o veículo. O veículo na oficina (ou inativo) deixa de ser oferecido na atividade nova
 * (lib/veiculo-sugestao), mas a que já estava marcada continua com ele: a ficha avisa e leva a cada OS para trocar.
 */
import { prisma } from "@/lib/prisma";
import { filtroOrdensQueVe, type QuemVe } from "@/lib/escopo/proprios";
import { chaveDiaBR } from "@/lib/fuso";

export interface OsMarcada { osId: string; numero: string; /** "AAAA-MM-DD"; null = sem data */ dia: string | null }

/** Uma por OS, da mais próxima para a mais distante; só as que a pessoa vê */
export async function osMarcadasDoVeiculo(empresaId: string, veiculoId: string, quem: QuemVe): Promise<OsMarcada[]> {
  const atividades = await prisma.atividadeOs.findMany({
    where: { empresaId, veiculoId, status: "AGENDADA", ordemServico: { AND: [{ status: { notIn: ["CONCLUIDA", "CANCELADA"] } }, filtroOrdensQueVe(quem)] } },
    orderBy: [{ dataAgendada: { sort: "asc", nulls: "last" } }, { id: "asc" }], select: { dataAgendada: true, ordemServico: { select: { id: true, numero: true } } },
  });
  const vistas = new Map<string, OsMarcada>();
  for (const a of atividades) {
    if (!vistas.has(a.ordemServico.id)) vistas.set(a.ordemServico.id, { osId: a.ordemServico.id, numero: a.ordemServico.numero, dia: a.dataAgendada ? chaveDiaBR(a.dataAgendada) : null });
  }
  return [...vistas.values()];
}
