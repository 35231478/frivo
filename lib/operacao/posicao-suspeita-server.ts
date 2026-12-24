/** As atividades do dia com o endereço fora da cidade do cadastro (lib/operacao/posicao-suspeita): só lê os locais dessas cidades */
import { prisma } from "@/lib/prisma";
import { posicoesSuspeitas } from "@/lib/operacao/posicao-suspeita";
import type { AtividadeDoDia } from "@/lib/operacao/atividades-do-dia-server";

/** id da atividade → a cidade do cadastro e a distância */
export async function enderecosForaDaCidade(empresaId: string, atividades: AtividadeDoDia[]): Promise<Record<string, { cidade: string; km: number }>> {
  const osIds = [...new Set(atividades.filter((a) => typeof a.unidade?.lat === "number").map((a) => a.osId))];
  if (!osIds.length) return {};
  const doDia = await prisma.ordemServico.findMany({ where: { empresaId, id: { in: osIds } }, select: { id: true, unidadeId: true, unidade: { select: { cidade: true, estado: true } } } });
  const cidades = [...new Set(doDia.map((o) => o.unidade?.cidade).filter((c): c is string => !!c?.trim()))];
  if (!cidades.length) return {};
  const locais = await prisma.unidade.findMany({
    where: { empresaId, cidade: { in: cidades }, latitude: { not: null }, longitude: { not: null } },
    select: { id: true, cidade: true, estado: true, latitude: true, longitude: true },
  });
  const suspeitas = posicoesSuspeitas(locais.map((l) => ({ id: l.id, cidade: l.cidade, estado: l.estado, lat: l.latitude!, lng: l.longitude! })));
  const daOs = new Map(doDia.map((o) => [o.id, o]));
  return Object.fromEntries(atividades.flatMap((a) => {
    const os = daOs.get(a.osId), km = os?.unidadeId ? suspeitas.get(os.unidadeId) : undefined;
    return km === undefined ? [] : [[a.id, { cidade: [os!.unidade?.cidade, os!.unidade?.estado].filter(Boolean).join("/"), km: Math.round(km) }]];
  }));
}
