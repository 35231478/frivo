import { prisma } from "@/lib/prisma";
import { chaveDiaCivil } from "@/lib/fuso";
import { contraparteDaConta } from "@/lib/financeiro/lancamento";
import { lerRateioPagar } from "@/lib/financeiro/rateio-pagar-server";
import { lerRateio } from "@/lib/financeiro/rateio-receber-server";
import type { CamposDaConta } from "@/components/financeiro/lancamento/form-lancamento";

const dia = (d: Date | null) => (d ? chaveDiaCivil(d) : null);

/**
 * "Clonar lançamento" (Extrato › Ações, como no Conta Azul): os campos de uma conta da empresa para abrir a Nova
 * receita ou a Nova despesa já preenchida. Nada é gravado aqui: a cópia nasce quando a pessoa salva, pela rota de
 * criar (com as regras dela). Anexos, baixas e situação não vêm junto. null = a conta não é da empresa.
 */
export async function camposParaClonar(empresaId: string, lado: "receber" | "pagar", id: string): Promise<CamposDaConta | null> {
  if (lado === "pagar") {
    const c = await prisma.contaPagar.findFirst({ where: { id, empresaId } });
    if (!c) return null;
    return {
      contraparteId: contraparteDaConta(c), competencia: dia(c.dataCompetencia), descricao: c.descricao, valor: Number(c.valorTotal),
      categoriaId: c.categoriaId, centroCustoId: c.centroCustoId, codigoReferencia: c.codigoReferencia, vencimento: dia(c.dataVencimento),
      forma: c.formaPagamento, contaBancariaId: c.contaBancariaId, observacao: c.observacao, rateio: await lerRateioPagar(prisma, c.id),
    };
  }
  const c = await prisma.contaReceber.findFirst({ where: { id, empresaId, excluidaEm: null } });
  if (!c) return null;
  return {
    contraparteId: c.clienteId ?? "", competencia: dia(c.dataCompetencia), descricao: c.descricao, valor: Number(c.valor),
    categoriaId: c.categoriaId, centroCustoId: c.centroCustoId, codigoReferencia: c.codigoReferencia, vencimento: dia(c.dataVencimento),
    forma: c.formaPagamento, contaBancariaId: c.contaBancariaId, observacao: c.observacao, rateio: await lerRateio(prisma, c.id),
  };
}
