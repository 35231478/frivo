/**
 * A32 — Equipamentos › Visão geral, o lado do SERVIDOR. Os dados da ficha saem do MESMO lugar que a ficha do app
 * (lib/execucao/ficha-equipamento › fichasDeEquipamentos): a foto, o PMOC, as pendências, os atendimentos, as medições
 * e as peças. O escritório não tira nenhuma visita (o app tira a de agora) e a foto vem pela rota do escritório.
 * Os valores (lib/equipamento/visao-geral) só com "Financeiro › Visualizar". Sempre da EMPRESA da sessão.
 */
import { prisma } from "@/lib/prisma";
import { pode, type Permissoes } from "@/lib/permissoes";
import { ROTA_FOTO } from "@/lib/arquivos/foto-equipamento-ref";
import { apresentarEquipamento, SELECT_EQUIP_EXECUCAO } from "@/lib/execucao/dados";
import { fichasDeEquipamentos, type QuemVeFicha } from "@/lib/execucao/ficha-equipamento";
import { resumirValores, type ValoresEquipamento, type VisaoGeralEquipamento } from "@/lib/equipamento/visao-geral";

/** Quem vê os valores do equipamento: a mesma permissão do financeiro da OS */
export const podeVerValoresEquipamento = (quem: QuemVeFicha) => pode(quem.permissoes as Permissoes, "financeiro", "visualizar", quem.role ?? undefined);

export async function visaoGeralDoEquipamento(empresaId: string, equipamentoId: string, quem: QuemVeFicha): Promise<VisaoGeralEquipamento | null> {
  const eq = await prisma.equipamento.findFirst({
    where: { id: equipamentoId, empresaId },
    select: { ...SELECT_EQUIP_EXECUCAO, qrcode: { select: { codigo: true } } },
  });
  if (!eq) return null;
  const verValores = podeVerValoresEquipamento(quem);

  const [ligados, fichas, valores] = await Promise.all([
    // A condensadora a que ele está ligado e as internas ligadas a ele: o bloco Unidade externa
    prisma.equipamento.findMany({
      where: { empresaId, OR: [...(eq.ligadaAId ? [{ id: eq.ligadaAId }] : []), { ligadaAId: eq.id }] },
      select: SELECT_EQUIP_EXECUCAO, orderBy: [{ localizacao: "asc" }, { criadoEm: "asc" }], take: 200,
    }),
    fichasDeEquipamentos(empresaId, [eq.id], { foraDaAtividade: null, esconderValores: !verValores, quem, rotaFoto: ROTA_FOTO.escritorio }),
    verValores ? valoresDoEquipamento(empresaId, eq.id) : Promise.resolve(null),
  ]);
  const ficha = fichas[eq.id];
  if (!ficha) return null;
  return {
    info: apresentarEquipamento(eq),
    conhecidos: ligados.map(apresentarEquipamento),
    qr: eq.qrcode?.codigo ?? null,
    ficha,
    valores,
  };
}

/** O que já foi cobrado por causa do equipamento (OS e atividade canceladas não contam; material tirado também não) */
export async function valoresDoEquipamento(empresaId: string, equipamentoId: string, hoje: Date = new Date()): Promise<ValoresEquipamento> {
  const valendo = { status: { not: "CANCELADA" as const } };
  const [materiais, adicionais] = await Promise.all([
    prisma.atividadeMaterial.findMany({
      where: { empresaId, equipamentoId, removidoEm: null, itemCobrado: { isNot: null }, atividade: valendo, ordemServico: valendo },
      select: { criadoEm: true, itemCobrado: { select: { valorTotal: true } } },
    }),
    prisma.servicoAdicional.findMany({
      // "A avaliar" conta mesmo sem valor ainda (o escritório vê que há o que decidir)
      where: { empresaId, equipamentoId, statusCobranca: { not: "NAO_COBRAR" }, atividade: valendo, ordemServico: valendo },
      select: { criadoEm: true, valor: true, statusCobranca: true },
    }),
  ]);
  return resumirValores(
    materiais.map((m) => ({ valor: Number(m.itemCobrado?.valorTotal ?? 0), data: m.criadoEm.toISOString() })),
    adicionais.map((a) => ({ valor: Number(a.valor ?? 0), data: a.criadoEm.toISOString(), status: a.statusCobranca })),
    hoje,
  );
}
