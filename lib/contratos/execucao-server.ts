import { prisma } from "@/lib/prisma";
import { totaisDoContrato, type TipoDescontoContrato } from "@/lib/contratos/itens";
import { comValorGlobal, execucaoDoContrato, type Execucao } from "@/lib/contratos/execucao";
import { contratoPublico } from "@/lib/contratos/publico-server";
import type { ResumoAno } from "@/lib/contratos/parcela";
import type { Repeticao } from "@/lib/financeiro/contrato-previsao";

type Contrato = Repeticao & {
  id: string; status: string; dataInicio: Date; dataFim: Date | null; valorMensal: unknown; valorGlobal?: unknown; descontoTipo: TipoDescontoContrato | null; desconto: unknown;
  itens: { quantidade: unknown; valorUnitario: unknown }[]; cliente: { orgaoPublico: boolean };
};

/** O quadro "Execução do contrato". null = contrato particular. `porAno`: o recebido e o que falta receber, já somados na ficha */
export async function execucaoParaVer(empresaId: string, c: Contrato, porAno: readonly ResumoAno[]): Promise<Execucao | null> {
  if (!(await contratoPublico(empresaId, c.id, c.cliente))) return null;
  const contas = await prisma.contaReceber.findMany({
    where: { empresaId, contratoId: c.id, excluidaEm: null, refAno: { not: null }, refMes: { not: null } },
    select: { refAno: true, refMes: true, status: true, valor: true, medicao: { select: { status: true, valorLiquido: true, valorRetencoes: true, valorTotal: true } } },
  });
  const faturadas = contas.filter((x) => x.status !== "PREVISTO" && x.status !== "CANCELADO");
  const chaves = new Set(faturadas.map((x) => `${x.refAno}-${x.refMes}`));
  const abertas = contas.filter((x) => x.status === "PREVISTO").reduce((s, x) => s + Number(x.valor), 0);
  return comValorGlobal(execucaoDoContrato({
    ...c, valorMensal: Number(c.valorMensal ?? 0),
    descontoMensal: totaisDoContrato(c.itens.map((i) => ({ quantidade: Number(i.quantidade), valorUnitario: Number(i.valorUnitario) })), { tipo: c.descontoTipo, valor: c.desconto == null ? null : Number(c.desconto) }).desconto,
    recebido: porAno.reduce((s, a) => s + a.recebido, 0),
    // O que já foi faturado e ainda não entrou (a previsão não é conta a receber do órgão)
    aReceber: Math.max(0, porAno.reduce((s, a) => s + a.aReceber, 0) - abertas),
    // A mesma competência pode ter a conta cancelada e a que valeu depois: vale a viva
    // O desconto é o que o total tem a menos que os itens: em R$ ou em %, a mesma conta da glosa na fatura
    parcelas: contas.filter((x) => x.status !== "CANCELADO" || !chaves.has(`${x.refAno}-${x.refMes}`)).map((x) => ({
      ano: x.refAno!, mes: x.refMes!, status: x.status, valor: Number(x.valor),
      fatura: x.medicao && x.medicao.status !== "CANCELADA" ? { liquido: Number(x.medicao.valorLiquido), retencoes: Number(x.medicao.valorRetencoes), desconto: Math.max(0, Number(x.medicao.valorTotal) - Number(x.medicao.valorLiquido)) } : null,
    })),
  }), c.valorGlobal == null ? null : Number(c.valorGlobal));
}
