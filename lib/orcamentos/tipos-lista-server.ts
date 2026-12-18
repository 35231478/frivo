/**
 * O Tipo na lista de Orçamentos (varredura 16/12, CO-21; decisão do Edione: "esconder"). A proposta de contrato
 * não se cria mais: o filtro Tipo e a coluna Tipo só aparecem na empresa que ainda tem alguma (de qualquer
 * situação, cancelada inclusive). Sem nenhuma, todo orçamento é do mesmo tipo e os dois sobram.
 */
import { prisma } from "@/lib/prisma";
import { LABELS_TIPO_ORCAMENTO } from "@/lib/utils";

export async function tiposDaListaOrcamentos(empresaId: string): Promise<{ value: string; label: string }[]> {
  const proposta = await prisma.orcamento.findFirst({ where: { empresaId, tipo: "PROPOSTA_CONTRATO" }, select: { id: true } });
  return proposta ? Object.entries(LABELS_TIPO_ORCAMENTO).map(([value, label]) => ({ value, label })) : [];
}
