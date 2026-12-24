/** O bloco "Maiores inadimplentes" do Painel financeiro (desligado por padrão: cada pessoa liga em Personalizar). */
import { prisma } from "@/lib/prisma";
import { diasAteDiaCivil } from "@/lib/fuso";
import { CARD_SO_COBRANCAS, condCardPeriodoReceber } from "@/lib/listas/filtros";
import { saldoDoAgregado } from "@/lib/financeiro/parcelas-server";
import { nomeDoCliente, SEM_CLIENTE } from "@/lib/financeiro/sem-cliente";

/** Quantos clientes o painel mostra; os outros estão em Inadimplentes */
export const MAX_INADIMPLENTES = 3;

/**
 * Quem deve mais: os primeiros da tela Inadimplentes, na mesma ordem (o maior saldo, depois o maior atraso), pelas
 * mesmas contas do card Vencidos. A soma por cliente é do banco: só vêm os nomes dos que aparecem.
 */
export async function dadosInadimplentes(empresaId: string, agora = new Date()) {
  const grupos = await prisma.contaReceber.groupBy({
    by: ["clienteId"], where: { empresaId, excluidaEm: null, AND: [CARD_SO_COBRANCAS, condCardPeriodoReceber("VENCIDO", agora) ?? {}] as object[] },
    _sum: { valor: true, valorRecebido: true }, _min: { dataVencimento: true }, _count: { _all: true },
  });
  const devendo = grupos.map((g) => ({
    clienteId: g.clienteId, valor: saldoDoAgregado(g), parcelas: g._count._all,
    dias: g._min.dataVencimento ? Math.max(0, -(diasAteDiaCivil(g._min.dataVencimento, agora) ?? 0)) : 0,
  })).filter((g) => g.valor > 0).sort((a, b) => b.valor - a.valor || b.dias - a.dias);
  const maiores = devendo.slice(0, MAX_INADIMPLENTES);
  const ids = maiores.flatMap((g) => g.clienteId ?? []);
  const clientes = ids.length ? await prisma.cliente.findMany({ where: { empresaId, id: { in: ids } }, select: { id: true, nome: true, nomeFantasia: true } }) : [];
  const nomes = new Map(clientes.map((c) => [c.id, nomeDoCliente(c)]));
  return { clientes: devendo.length, maiores: maiores.map((g) => ({ ...g, nome: (g.clienteId && nomes.get(g.clienteId)) || SEM_CLIENTE })) };
}
