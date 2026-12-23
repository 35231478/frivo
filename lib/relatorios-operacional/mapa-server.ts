/**
 * RELATÓRIOS › MAPA DE CALOR: quantas atividades do período há em cada local de atendimento. São as mesmas atividades da
 * Distribuição por tipo de OS (`lista=periodo`): as do mapa e as sem endereço no mapa somam o total do período.
 */
import { prisma } from "@/lib/prisma";
import type { ContextoRelatorio } from "./contexto";
import { whereAtividadesRelatorio } from "./servidor";

export interface LocalNoMapa { id: string; cliente: string; local: string; cidade: string | null; lat: number; lng: number; quantas: number }
export interface PainelMapa { locais: LocalNoMapa[]; total: number; noMapa: number; semEndereco: number }

/** 0,0 não é endereço (a regra do Mapa) */
const temPosicao = (u: { latitude: number | null; longitude: number | null }) => u.latitude !== null && u.longitude !== null && !(u.latitude === 0 && u.longitude === 0);

export async function painelMapa(ctx: ContextoRelatorio): Promise<PainelMapa> {
  const where = whereAtividadesRelatorio(ctx, { lista: "periodo", em: null, tipo: null, colab: null });
  // O banco conta por OS; o local é o da OS
  const porOs = await prisma.atividadeOs.groupBy({ by: ["ordemServicoId"], where, _count: { _all: true } });
  const ordens = await prisma.$queryRaw<{ id: string; u: string }[]>`
    SELECT id, unidade_id AS u FROM ordens_servico WHERE empresa_id = ${ctx.empresaId} AND id = ANY(${porOs.map((o) => o.ordemServicoId)}::text[]) AND unidade_id IS NOT NULL`;
  const localDa = new Map(ordens.map((o) => [o.id, o.u]));
  const quantas = new Map<string, number>();
  let total = 0;
  for (const { ordemServicoId, _count: { _all: n } } of porOs) {
    total += n;
    const u = localDa.get(ordemServicoId);
    if (u) quantas.set(u, (quantas.get(u) ?? 0) + n);
  }
  const ids = [...quantas.keys()];
  const locais: LocalNoMapa[] = [];
  for (let i = 0; i < ids.length; i += 10_000) {
    for (const u of await prisma.unidade.findMany({
      where: { empresaId: ctx.empresaId, id: { in: ids.slice(i, i + 10_000) } },
      select: { id: true, nome: true, cidade: true, latitude: true, longitude: true, cliente: { select: { nome: true, nomeFantasia: true } } },
    })) if (temPosicao(u)) locais.push({ id: u.id, cliente: u.cliente.nomeFantasia || u.cliente.nome, local: u.nome, cidade: u.cidade, lat: u.latitude!, lng: u.longitude!, quantas: quantas.get(u.id)! });
  }
  locais.sort((a, b) => b.quantas - a.quantas || a.cliente.localeCompare(b.cliente, "pt-BR") || a.id.localeCompare(b.id));
  const noMapa = locais.reduce((s, l) => s + l.quantas, 0);
  return { locais, total, noMapa, semEndereco: total - noMapa };
}
