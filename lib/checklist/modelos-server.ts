/**
 * D10 — CHECKLIST POR TIPO DE OS no servidor: qual modelo cada tipo de equipamento usa NUMA atividade, e o
 * congelamento. Um caminho só para o app do técnico, a execução no escritório, o "Tudo OK" e a validação da resposta.
 *
 *  - Atividade AGENDADA: o modelo do tipo da OS hoje (nada é gravado; o escritório ainda pode mudar a configuração).
 *  - Atividade que já começou: o modelo CONGELADO (atividade_checklist_modelos). Se ainda não há (começou antes desta
 *    versão, ou o equipamento de um tipo novo entrou depois do início), resolve com os modelos que já existiam no
 *    início dela e congela na hora — a OS em andamento nunca troca de checklist no meio.
 */
import { prisma } from "@/lib/prisma";
import { modeloParaTipoOs } from "@/lib/checklist/modelos";

export interface AtividadeParaModelo {
  id: string; empresaId: string; tipoOsId: string | null; status: string;
  /** Quando começou (sem isso, o "criado em" da atividade serve de limite) */
  iniciadaEm?: Date | null; criadoEm?: Date | null;
}

/** tipoEquipamentoId → modeloId (null = o checklist geral) */
export type ModelosDaAtividade = Map<string, string | null>;

const comecou = (status: string) => status !== "AGENDADA";

/** Os modelos que valem nesta atividade, um por tipo de equipamento; congela os que faltam se ela já começou */
export async function modelosDaAtividade(a: AtividadeParaModelo, tipoIds: readonly string[], opcoes: { congelar?: boolean } = {}): Promise<ModelosDaAtividade> {
  const mapa: ModelosDaAtividade = new Map();
  const tipos = [...new Set(tipoIds.filter(Boolean))];
  if (!tipos.length) return mapa;
  const congelar = opcoes.congelar ?? comecou(a.status);
  const guardados = await prisma.atividadeChecklistModelo.findMany({
    where: { atividadeId: a.id, tipoEquipamentoId: { in: tipos } }, select: { tipoEquipamentoId: true, modeloId: true },
  });
  for (const g of guardados) mapa.set(g.tipoEquipamentoId, g.modeloId);
  const faltam = tipos.filter((t) => !mapa.has(t));
  if (!faltam.length) return mapa;

  const modelos = a.tipoOsId ? await prisma.checklistModelo.findMany({
    where: { empresaId: a.empresaId, tipoEquipamentoId: { in: faltam }, ativo: true, tiposOsIds: { has: a.tipoOsId } },
    orderBy: { criadoEm: "asc" },
    select: { id: true, tipoEquipamentoId: true, tiposOsIds: true, ativo: true, criadoEm: true },
  }) : [];
  // Já começou: só os modelos que existiam no início (a OS não pega um modelo que nasceu no meio dela)
  const ate = comecou(a.status) ? (a.iniciadaEm ?? a.criadoEm ?? null) : null;
  for (const t of faltam) mapa.set(t, modeloParaTipoOs(modelos.filter((m) => m.tipoEquipamentoId === t), a.tipoOsId, ate));

  if (congelar) {
    await prisma.atividadeChecklistModelo.createMany({
      data: faltam.map((t) => ({ empresaId: a.empresaId, atividadeId: a.id, tipoEquipamentoId: t, modeloId: mapa.get(t) ?? null })),
      skipDuplicates: true,
    });
    // Corrida (dois pedidos ao mesmo tempo): vale o que ficou gravado
    const agora = await prisma.atividadeChecklistModelo.findMany({
      where: { atividadeId: a.id, tipoEquipamentoId: { in: faltam } }, select: { tipoEquipamentoId: true, modeloId: true },
    });
    for (const g of agora) mapa.set(g.tipoEquipamentoId, g.modeloId);
  }
  return mapa;
}

/** O filtro do Prisma para os itens ATIVOS dos modelos escolhidos (um OR por tipo de equipamento) */
export function filtroItensDosModelos(empresaId: string, mapa: ModelosDaAtividade) {
  return { empresaId, ativo: true, OR: [...mapa].map(([tipoEquipamentoId, modeloId]) => ({ tipoEquipamentoId, modeloId })) };
}

/** Os dados da atividade que a escolha do modelo precisa */
export const SELECT_ATIVIDADE_MODELO = { id: true, empresaId: true, tipoOsId: true, status: true, iniciadaEm: true, criadoEm: true } as const;

/** Ao iniciar: congela o modelo de cada tipo dos equipamentos já vinculados (os que entrarem depois congelam ao abrir) */
export async function congelarModelosAoIniciar(empresaId: string, atividadeId: string): Promise<ModelosDaAtividade> {
  const [a, vinculos] = await Promise.all([
    prisma.atividadeOs.findFirst({ where: { id: atividadeId, empresaId }, select: SELECT_ATIVIDADE_MODELO }),
    prisma.atividadeEquipamento.findMany({ where: { atividadeId }, select: { equipamento: { select: { tipoEquipamentoId: true } } } }),
  ]);
  if (!a) return new Map();
  const tipos = vinculos.map((v) => v.equipamento.tipoEquipamentoId).filter((x): x is string => !!x);
  return modelosDaAtividade(a, tipos, { congelar: true });
}
