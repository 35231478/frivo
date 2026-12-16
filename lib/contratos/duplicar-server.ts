import { prisma } from "@/lib/prisma";
import { semDecimal } from "@/lib/decimal";
import { INCLUIR_CONTRATO } from "@/lib/contratos/ficha-server";

/**
 * Item 5 (Duplicar, como no Field): o contrato que serve de modelo para o Novo contrato. Vem o que se repete (cliente,
 * locais, itens, faturamento, prazos de atendimento, reajuste); fica de fora o que é só do contrato de origem: anexos,
 * reajustes aplicados, histórico, ART e o vendedor (o formulário também limpa número e datas). Outra empresa: null.
 */
export async function modeloParaDuplicar(empresaId: string, contratoId: string | undefined) {
  if (!contratoId) return null;
  const c = await prisma.contrato.findFirst({ where: { id: contratoId, empresaId }, include: INCLUIR_CONTRATO });
  if (!c) return null;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { vendedor, anexos, reajustes, historicoStatus, artItens, ...resto } = c;
  return semDecimal({ ...resto, anexos: [], reajustes: [], historicoStatus: [], artItens: [] });
}
