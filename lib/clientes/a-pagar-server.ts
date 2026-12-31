import { condicoesDaFolha, semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { prisma } from "@/lib/prisma";
import { hojeDiaCivil } from "@/lib/fuso";
import { pode, type Permissoes } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";
import { STATUS_PAGAR_EM_ABERTO } from "@/lib/financeiro/fluxo-caixa";
import type { LadoAPagar } from "@/lib/clientes/cabecalho";

/**
 * O lado A PAGAR do cadastro que também é fornecedor (o vencido e os próximos 30 dias, pelo saldo). Só para quem abre o
 * Contas a pagar, com o módulo ligado: para os outros, null e nenhum valor sai do servidor.
 */
export async function aPagarDoCadastro(u: { empresaId: string; permissoes?: unknown; role?: string }, fornecedorId: string | null | undefined): Promise<LadoAPagar | null> {
  if (!fornecedorId || !pode(u.permissoes as Permissoes, "financeiro", "visualizar", u.role) || !(await temModulo(u.empresaId, "financeiro"))) return null;
  // Soma de um favorecido só: sem a permissão Custo de pessoal, a folha dele fica de fora
  const semFolha = semFolhaPara(u) ? (await condicoesDaFolha(u.empresaId)).semFolha : {};
  const hoje = hojeDiaCivil(), em30 = hojeDiaCivil(new Date(), 31);
  const soma = async (dataVencimento: { lt: Date; gte?: Date }) => Number((await prisma.contaPagar.aggregate({
    where: { empresaId: u.empresaId, fornecedorId, status: { in: [...STATUS_PAGAR_EM_ABERTO] }, dataVencimento, AND: [semFolha] }, _sum: { saldoRestante: true },
  }))._sum.saldoRestante ?? 0);
  const [vencido, proximos30Dias] = await Promise.all([soma({ lt: hoje }), soma({ gte: hoje, lt: em30 })]);
  return { fornecedorId, vencido, proximos30Dias };
}
