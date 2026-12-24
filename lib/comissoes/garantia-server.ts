/**
 * D-34 (decisão do Edione, 23/12/2026): comissão do técnico na OS de GARANTIA.
 *  - quem fez o serviço original não recebe de novo; outro técnico recebe normalmente (a parte de quem não
 *    recebe não passa para os colegas);
 *  - garantia por CORTESIA (fora do prazo) paga normal;
 *  - o original é olhado por equipamento: numa OS de 5 aparelhos, conta quem estava na atividade em que AQUELE aparelho
 *    foi feito. Sem o aparelho na original (ou OS sem equipamento), contam todos os que estavam nas atividades concluídas;
 *  - garantia de uma OS que já era de garantia: vale quem esteve em qualquer uma das voltas, até a primeira cobrada ou
 *    dada por cortesia (essas pagaram comissão normal, e o prazo da anterior já tinha acabado).
 */
import type { Prisma } from "@prisma/client";
import { quemConta, SELECT_QUEM_CONTA } from "@/lib/equipes/presentes";

export interface MarcaDeGarantia { emGarantia: boolean; garantiaDeOsId: string | null; garantiaCortesiaMotivo: string | null }

interface ServicoOriginal { todos: string[]; porEquipamento: Map<string, string[]> }
export type ServicosOriginais = readonly ServicoOriginal[];

/** Garantia no prazo, com a original gravada. Cortesia e OS cobrada ficam de fora. */
export const garantiaSemComissao = (os: MarcaDeGarantia) => os.emGarantia && !os.garantiaCortesiaMotivo && !!os.garantiaDeOsId;

/** As voltas em cadeia são raras; o limite só protege contra uma ligação em círculo */
const VOLTAS_MAX = 20;

export async function servicosOriginais(db: Prisma.TransactionClient, empresaId: string, os: MarcaDeGarantia & { id: string }): Promise<ServicosOriginais> {
  const lista: ServicoOriginal[] = [];
  const vistas = new Set([os.id]);
  let atual: MarcaDeGarantia = os;
  while (garantiaSemComissao(atual) && !vistas.has(atual.garantiaDeOsId!) && vistas.size <= VOLTAS_MAX) {
    vistas.add(atual.garantiaDeOsId!);
    const o = await db.ordemServico.findFirst({
      where: { id: atual.garantiaDeOsId!, empresaId, status: { not: "CANCELADA" } },
      select: {
        emGarantia: true, garantiaDeOsId: true, garantiaCortesiaMotivo: true,
        atividades: { where: { status: "CONCLUIDA" }, select: { ...SELECT_QUEM_CONTA, equipamentos: { where: { feito: true }, select: { equipamentoId: true } } } },
      },
    });
    if (!o) break;
    const porEquipamento = new Map<string, string[]>();
    for (const a of o.atividades) for (const e of a.equipamentos) porEquipamento.set(e.equipamentoId, [...(porEquipamento.get(e.equipamentoId) ?? []), ...quemConta(a)]);
    lista.push({ todos: o.atividades.flatMap((a) => quemConta(a)), porEquipamento });
    atual = o;
  }
  return lista;
}

/** Os colaboradores que fizeram o serviço original deste equipamento (null = a OS inteira) */
export const quemFezOOriginal = (servicos: ServicosOriginais, equipamentoId: string | null): string[] =>
  [...new Set(servicos.flatMap((s) => (equipamentoId ? s.porEquipamento.get(equipamentoId) : undefined) ?? s.todos))];

/**
 * As comissões já nascidas que a regra da garantia não paga (a OS virou garantia depois): saem do "previsto" do extrato e
 * do relatório do mês. Mesma conta do executor: por equipamento, pelo colaborador ou pelo login dele.
 */
export async function semPagarPorGarantia(
  db: Prisma.TransactionClient, empresaId: string, cs: readonly { id: string; ordemServicoId: string | null; equipamentoId: string | null; tecnicoId: string | null; usuarioId: string | null }[],
): Promise<Set<string>> {
  const fora = new Set<string>();
  const ids = [...new Set(cs.map((c) => c.ordemServicoId).filter((x): x is string => !!x))];
  if (!ids.length) return fora;
  const oss = await db.ordemServico.findMany({
    where: { empresaId, id: { in: ids }, emGarantia: true, garantiaDeOsId: { not: null } }, select: { id: true, emGarantia: true, garantiaDeOsId: true, garantiaCortesiaMotivo: true },
  });
  if (!oss.length) return fora;
  const { participantesDosTecnicos } = await import("./executor-server");
  for (const os of oss) {
    const originais = await servicosOriginais(db, empresaId, os);
    const pessoas = await participantesDosTecnicos(db, empresaId, [...new Set(originais.flatMap((s) => s.todos))], true);
    for (const c of cs) {
      if (c.ordemServicoId !== os.id) continue;
      if (quemFezOOriginal(originais, c.equipamentoId).some((t) => t === c.tecnicoId || (!!c.usuarioId && pessoas.get(t)?.usuarioId === c.usuarioId))) fora.add(c.id);
    }
  }
  return fora;
}
