/**
 * D-34 (decisão do Edione, 23/12/2026): comissão do técnico na OS de GARANTIA.
 *  - quem fez o serviço original não recebe de novo; outro técnico recebe a parte dele, normal (a parte de quem não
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
