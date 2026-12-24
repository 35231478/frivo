import { prisma } from "@/lib/prisma";
import { chaveDiaCivil } from "@/lib/fuso";
import { formatarCpfCnpj } from "@/lib/utils";
import { contraparteDaConta } from "@/lib/financeiro/lancamento";
import type { ParcelaPlano } from "@/lib/financeiro/parcelas";
import { distribuirRateio, rateioNoValor, type LinhaRateio } from "@/lib/financeiro/rateio";
import { PAGAMENTOS_COM_ENCARGO, valorLancadoPagar } from "@/lib/financeiro/pagamento-pagar";
import { lerRateioPagar } from "@/lib/financeiro/rateio-pagar-server";
import { lerRateio } from "@/lib/financeiro/rateio-receber-server";
import type { CamposDaConta } from "@/components/financeiro/lancamento/form-lancamento";

const dia = (d: Date | null) => (d ? chaveDiaCivil(d) : null);

/**
 * A conta antiga (ou de antes do cadastro) tem só o nome e o CNPJ do fornecedor escritos: a cópia leva o cadastro ativo
 * com esse CNPJ ou, sem CNPJ, com esse mesmo nome. Nenhum, ou mais de um com o nome: em branco, para escolher.
 */
async function fornecedorPeloTexto(empresaId: string, c: { fornecedor: string; fornecedorCnpj: string | null }): Promise<string> {
  const doc = (c.fornecedorCnpj ?? "").replace(/\D/g, "");
  const nome = c.fornecedor.trim();
  if (!doc && !nome) return "";
  const achados = await prisma.fornecedor.findMany({
    where: { empresaId, ativo: true, ...(doc ? { documento: { in: [doc, formatarCpfCnpj(doc)] } } : { nome: { equals: nome, mode: "insensitive" } }) },
    select: { id: true }, take: 2,
  });
  return achados.length === 1 ? achados[0].id : "";
}

/**
 * O lançamento inteiro de uma parcela: o total, o 1º vencimento e o mesmo parcelamento, com o rateio levado ao total.
 * Parcela sem vencimento (previsão): vai só o total, e o parcelamento é escolhido na Nova.
 */
function lancamentoInteiro(parcelas: { valor: number; vencimento: Date | null }[], rateio: LinhaRateio[]): Partial<CamposDaConta> {
  const valor = Math.round(parcelas.reduce((s, p) => s + p.valor * 100, 0)) / 100;
  const plano = parcelas.flatMap((p): ParcelaPlano[] => (p.vencimento ? [{ valor: p.valor, vencimento: chaveDiaCivil(p.vencimento) }] : []));
  return {
    valor, rateio: distribuirRateio(rateio, valor),
    ...(plano.length === parcelas.length && { vencimento: plano[0].vencimento, parcelas: plano }),
  };
}

/**
 * "Clonar lançamento" (menu da conta e Extrato › Ações, como no Conta Azul): os campos de uma conta da empresa para abrir a Nova
 * receita ou a Nova despesa já preenchida. Nada é gravado aqui: a cópia nasce quando a pessoa salva, pela rota de
 * criar (com as regras dela). A parcela copia o lançamento inteiro, com o mesmo parcelamento, e não só a parte dela.
 * Anexos, baixas e situação não vêm junto. null = a conta não é da empresa.
 */
export async function camposParaClonar(empresaId: string, lado: "receber" | "pagar", id: string): Promise<CamposDaConta | null> {
  if (lado === "pagar") {
    const c = await prisma.contaPagar.findFirst({ where: { id, empresaId }, include: { pagamentos: PAGAMENTOS_COM_ENCARGO } });
    if (!c) return null;
    const valor = valorLancadoPagar(c), rateio = rateioNoValor(await lerRateioPagar(prisma, c.id), valor);
    // No pagar não há linha do lançamento: ele é a soma das parcelas, que apontam para a 1ª
    const irmas = c.lancamentoId
      ? await prisma.contaPagar.findMany({ where: { empresaId, lancamentoId: c.lancamentoId }, orderBy: { parcelaNumero: "asc" }, select: { valorTotal: true, dataVencimento: true, pagamentos: PAGAMENTOS_COM_ENCARGO } })
      : [];
    return {
      contraparteId: contraparteDaConta(c) || await fornecedorPeloTexto(empresaId, c), competencia: dia(c.dataCompetencia), descricao: c.descricao, valor,
      categoriaId: c.categoriaId, centroCustoId: c.centroCustoId, codigoReferencia: c.codigoReferencia, vencimento: dia(c.dataVencimento),
      forma: c.formaPagamento, contaBancariaId: c.contaBancariaId, observacao: c.observacao, rateio,
      ...(irmas.length > 1 && lancamentoInteiro(irmas.map((p) => ({ valor: valorLancadoPagar(p), vencimento: p.dataVencimento })), rateio)),
    };
  }
  const pedida = await prisma.contaReceber.findFirst({ where: { id, empresaId, excluidaEm: null } });
  if (!pedida) return null;
  // No receber, o lançamento é uma linha própria: descrição, observação e rateio saem dela
  const c = (pedida.lancamentoId && await prisma.contaReceber.findFirst({ where: { id: pedida.lancamentoId, empresaId } })) || pedida;
  const rateio = await lerRateio(prisma, c.id);
  const parcelas = c.status === "PARCELADO"
    ? await prisma.contaReceber.findMany({ where: { empresaId, lancamentoId: c.id }, orderBy: { parcelaNumero: "asc" }, select: { valor: true, dataVencimento: true } })
    : [];
  return {
    contraparteId: c.clienteId ?? "", competencia: dia(c.dataCompetencia), descricao: c.descricao, valor: Number(c.valor),
    categoriaId: c.categoriaId, centroCustoId: c.centroCustoId, codigoReferencia: c.codigoReferencia, vencimento: dia(c.dataVencimento),
    forma: c.formaPagamento, contaBancariaId: c.contaBancariaId, observacao: c.observacao, rateio,
    ...(parcelas.length > 1 && lancamentoInteiro(parcelas.map((p) => ({ valor: Number(p.valor), vencimento: p.dataVencimento })), rateio)),
  };
}
