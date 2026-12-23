import { prisma } from "@/lib/prisma";
import { custosMedios } from "@/lib/estoque/custo";
import { arred } from "@/lib/estoque/regras";
import { reservadosDe } from "@/lib/estoque/servidor";

export interface QuantidadesProduto { disponivel: number; reservado: number; total: number; unidade: string; controlaEstoque: boolean; custoMedio?: number | null }

/** Disponível = saldo; Reservado = separado para OS, ainda não usado; Total = os dois (a conta da tela Estoque). null = não é da empresa */
export async function quantidadesDoProduto(empresaId: string, id: string, comCusto: boolean): Promise<QuantidadesProduto | null> {
  const p = await prisma.produto.findFirst({ where: { id, empresaId }, select: { saldo: true, unidade: true, controlaEstoque: true } });
  if (!p) return null;
  const [reservados, medios] = await Promise.all([reservadosDe(empresaId, [id]), comCusto ? custosMedios(empresaId, [id]) : null]);
  const disponivel = arred(Number(p.saldo));
  const reservado = reservados.get(id) ?? 0;
  return { disponivel, reservado, total: arred(disponivel + reservado), unidade: p.unidade, controlaEstoque: p.controlaEstoque, ...(medios && { custoMedio: medios.get(id) ?? null }) };
}
