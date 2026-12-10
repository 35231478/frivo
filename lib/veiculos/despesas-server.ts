/**
 * Despesas do veículo com vencimento (lib/veiculos/despesas): o servidor.
 *
 *  - `diasAvisoVeiculoDaEmpresa`: os dias de aviso da empresa (Configurações; padrão de fábrica 30).
 *  - `contasDosDocumentos`: os vínculos que a tela pode manter ao salvar (só os que já eram deste veículo).
 *  - `sincronizarDespesasDoVeiculo`: depois de salvar, cada documento com valor e vencimento tem a sua conta a pagar.
 *    A conta é criada pela numeração do Financeiro (proximoNumeroContaPagar) e o status sai do recálculo dele
 *    (recalcularContaPagar). Sem o módulo Financeiro, nenhuma conta nasce: o documento só avisa.
 *
 * Nada apaga conta: documento removido ou sem valor deixa a conta como está (o Financeiro cancela, se for o caso).
 */
import { prisma } from "@/lib/prisma";
import { temModulo } from "@/lib/modulos/servidor";
import { proximoNumeroContaPagar, recalcularContaPagar } from "@/lib/financeiro-server";
import { contaAcompanhaDocumento, despesaDoDocumento, diasAvisoVeiculo } from "@/lib/veiculos/despesas";
import { contaPadraoDaEmpresa } from "@/lib/financeiro/conta-padrao";
import { acompanharValorNoRateioPagar } from "@/lib/financeiro/rateio-pagar-server";
import { categoriaPadraoId } from "@/lib/financeiro/plano-categorias-server";

export async function diasAvisoVeiculoDaEmpresa(empresaId: string): Promise<number> {
  const c = await prisma.configuracao.findUnique({ where: { empresaId }, select: { veiculoAvisoDias: true } }).catch(() => null);
  return diasAvisoVeiculo(c?.veiculoAvisoDias);
}

/** As contas que os documentos deste veículo já tinham: a tela só pode devolver uma delas (nunca uma conta qualquer) */
export async function contasDosDocumentos(veiculoId: string | null): Promise<Set<string>> {
  if (!veiculoId) return new Set();
  const docs = await prisma.veiculoDocumento.findMany({ where: { veiculoId, contaPagarId: { not: null } }, select: { contaPagarId: true } });
  return new Set(docs.map((d) => d.contaPagarId!));
}

export interface ResultadoDespesas { criadas: number; atualizadas: number }

export async function sincronizarDespesasDoVeiculo(veiculoId: string, empresaId: string): Promise<ResultadoDespesas> {
  const r: ResultadoDespesas = { criadas: 0, atualizadas: 0 };
  if (!(await temModulo(empresaId, "financeiro"))) return r;
  const veiculo = await prisma.veiculo.findFirst({
    where: { id: veiculoId, empresaId },
    select: { placa: true, modelo: true, documentos: { select: { id: true, tipo: true, nome: true, valor: true, dataVencimento: true, contaPagarId: true } } },
  });
  if (!veiculo) return r;

  for (const doc of veiculo.documentos) {
    const despesa = despesaDoDocumento(doc, veiculo);
    if (!despesa) continue;
    const conta = doc.contaPagarId
      ? await prisma.contaPagar.findFirst({ where: { id: doc.contaPagarId, empresaId }, select: { id: true, status: true, valorPago: true, valorTotal: true, dataVencimento: true, descricao: true } })
      : null;
    if (conta) {
      if (!contaAcompanhaDocumento(conta)) continue;
      const mudou = Number(conta.valorTotal) !== despesa.valor || conta.dataVencimento?.getTime() !== despesa.vencimento.getTime() || conta.descricao !== despesa.descricao;
      if (!mudou) continue;
      await prisma.contaPagar.update({
        where: { id: conta.id },
        data: { valorTotal: despesa.valor, saldoRestante: despesa.valor, dataVencimento: despesa.vencimento, descricao: despesa.descricao },
      });
      // Rateio (P3): a conta que alguém rateou acompanha o valor novo, na proporção
      await acompanharValorNoRateioPagar(prisma, { empresaId, contaId: conta.id, novoTotal: despesa.valor });
      await recalcularContaPagar(conta.id);
      r.atualizadas++;
      continue;
    }
    const numero = await proximoNumeroContaPagar(empresaId);
    const nova = await prisma.contaPagar.create({
      data: {
        empresaId, numero, fornecedor: despesa.fornecedor, descricao: despesa.descricao,
        valorTotal: despesa.valor, valorPago: 0, saldoRestante: despesa.valor, status: "PENDENTE", dataVencimento: despesa.vencimento,
        contaBancariaId: await contaPadraoDaEmpresa(empresaId),
        // P2 do contas a pagar: a categoria padrão "Despesa de veículo" (sem configuração, sem categoria, como antes)
        categoriaId: await categoriaPadraoId(prisma, empresaId, "VEICULO"),
      },
      select: { id: true },
    });
    await prisma.veiculoDocumento.update({ where: { id: doc.id }, data: { contaPagarId: nova.id } });
    // Vencimento que já passou: o recálculo do Financeiro marca "Vencida"
    await recalcularContaPagar(nova.id);
    r.criadas++;
  }
  return r;
}

/** As contas dos documentos para a ficha (número e situação), de quem pode ver o Financeiro */
export async function contasDaFicha(empresaId: string, ids: (string | null)[]) {
  const validos = ids.filter((i): i is string => !!i);
  if (!validos.length) return {};
  const contas = await prisma.contaPagar.findMany({ where: { empresaId, id: { in: validos } }, select: { id: true, numero: true, status: true } });
  return Object.fromEntries(contas.map((c) => [c.id, { numero: c.numero, status: c.status as string }]));
}
