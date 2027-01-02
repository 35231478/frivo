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

/** tipoEquipamentoId → modeloId (null = o checklist geral; SEM_CHECKLIST = nenhum) */
export type ModelosDaAtividade = Map<string, string | null>;

/**
 * Leva de campo 05/12 (T2, item 12): o tipo de OS sem modelo próprio que NÃO usa o checklist geral abre SEM checklist
 * (antes caía no geral, que na prática era o da preventiva). Fica congelado como "sem checklist" (sem_checklist).
 * O modelo próprio continua valendo sempre — inclusive o "Vistoria" provisório criado por SQL (modelo com tipos_os_ids).
 */
export const SEM_CHECKLIST = "__sem_checklist__";

const comecou = (status: string) => status !== "AGENDADA";

/** Os modelos que valem nesta atividade, um por tipo de equipamento; congela os que faltam se ela já começou */
export async function modelosDaAtividade(a: AtividadeParaModelo, tipoIds: readonly string[], opcoes: { congelar?: boolean } = {}): Promise<ModelosDaAtividade> {
  return (await modelosDasAtividades(a.empresaId, [{ atividade: a, tipoIds }], opcoes)).get(a.id)!;
}

/**
 * O mesmo para várias atividades da empresa de uma vez (a OS com muitas visitas), com as mesmas consultas de uma só:
 * atividadeId → os modelos dela.
 */
export async function modelosDasAtividades(
  empresaId: string, lista: readonly { atividade: AtividadeParaModelo; tipoIds: readonly string[] }[], opcoes: { congelar?: boolean } = {},
): Promise<Map<string, ModelosDaAtividade>> {
  const mapas = new Map<string, ModelosDaAtividade>(lista.map((x) => [x.atividade.id, new Map()]));
  const pedidos = lista.map((x) => ({ a: x.atividade, tipos: [...new Set(x.tipoIds.filter(Boolean))] })).filter((x) => x.tipos.length);
  if (!pedidos.length) return mapas;
  const lerGuardados = async (ps: { a: AtividadeParaModelo; tipos: string[] }[]) => {
    const gs = await prisma.atividadeChecklistModelo.findMany({
      where: { atividadeId: { in: ps.map((p) => p.a.id) }, tipoEquipamentoId: { in: [...new Set(ps.flatMap((p) => p.tipos))] } },
      select: { atividadeId: true, tipoEquipamentoId: true, modeloId: true, semChecklist: true },
    });
    const pedidosDa = new Map(ps.map((p) => [p.a.id, new Set(p.tipos)]));
    // Só os tipos pedidos desta atividade (a consulta junta os de todas)
    for (const g of gs) if (pedidosDa.get(g.atividadeId)!.has(g.tipoEquipamentoId)) mapas.get(g.atividadeId)!.set(g.tipoEquipamentoId, g.semChecklist ? SEM_CHECKLIST : g.modeloId);
  };
  await lerGuardados(pedidos);
  const faltam = pedidos.map(({ a, tipos }) => ({ a, tipos: tipos.filter((t) => !mapas.get(a.id)!.has(t)) })).filter((x) => x.tipos.length);
  if (!faltam.length) return mapas;

  const tipoOsIds = [...new Set(faltam.flatMap((x) => x.a.tipoOsId ?? []))];
  const [modelos, tiposOs] = tipoOsIds.length ? await Promise.all([
    prisma.checklistModelo.findMany({
      where: { empresaId, tipoEquipamentoId: { in: [...new Set(faltam.flatMap((x) => x.tipos))] }, ativo: true, tiposOsIds: { hasSome: tipoOsIds } },
      orderBy: { criadoEm: "asc" },
      select: { id: true, tipoEquipamentoId: true, tiposOsIds: true, ativo: true, criadoEm: true },
    }),
    prisma.tipoOs.findMany({ where: { id: { in: tipoOsIds }, empresaId }, select: { id: true, checklistGeral: true } }),
  ]) : [[], []];
  const tipoOs = new Map(tiposOs.map((t) => [t.id, t]));
  for (const { a, tipos } of faltam) {
    // Já começou: só os modelos que existiam no início (a OS não pega um modelo que nasceu no meio dela)
    const ate = comecou(a.status) ? (a.iniciadaEm ?? a.criadoEm ?? null) : null;
    for (const t of tipos)
      mapas.get(a.id)!.set(t, modeloOuGeral(modeloParaTipoOs(modelos.filter((m) => m.tipoEquipamentoId === t), a.tipoOsId, ate), (a.tipoOsId && tipoOs.get(a.tipoOsId)) || null));
  }

  const aCongelar = faltam.filter((x) => opcoes.congelar ?? comecou(x.a.status));
  if (aCongelar.length) {
    await prisma.atividadeChecklistModelo.createMany({
      data: aCongelar.flatMap(({ a, tipos }) => tipos.map((t) => {
        const m = mapas.get(a.id)!.get(t) ?? null;
        return { empresaId, atividadeId: a.id, tipoEquipamentoId: t, modeloId: m === SEM_CHECKLIST ? null : m, semChecklist: m === SEM_CHECKLIST };
      })),
      skipDuplicates: true,
    });
    // Corrida (dois pedidos ao mesmo tempo): vale o que ficou gravado
    await lerGuardados(aCongelar);
  }
  return mapas;
}

/**
 * T2 (12): sem modelo próprio, o geral só para o tipo de OS que usa o checklist geral (o padrão de todo tipo que já
 * existia); a atividade sem tipo de OS segue no geral, como sempre.
 */
export function modeloOuGeral(modeloId: string | null, tipoOs: { checklistGeral: boolean } | null): string | null {
  if (modeloId) return modeloId;
  return tipoOs && tipoOs.checklistGeral === false ? SEM_CHECKLIST : null;
}

/** O filtro do Prisma para os itens ATIVOS dos modelos escolhidos (um OR por tipo de equipamento; "sem checklist" fica de fora) */
export function filtroItensDosModelos(empresaId: string, mapa: ModelosDaAtividade) {
  return { empresaId, ativo: true, OR: [...mapa].filter(([, modeloId]) => modeloId !== SEM_CHECKLIST).map(([tipoEquipamentoId, modeloId]) => ({ tipoEquipamentoId, modeloId })) };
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
