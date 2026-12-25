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
import { SEM_DESPESA_EXCLUIDA } from "@/lib/financeiro/despesa-excluida";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { temModulo } from "@/lib/modulos/servidor";
import { proximoNumeroContaPagar, recalcularContaPagar } from "@/lib/financeiro-server";
import { hojeDiaCivil } from "@/lib/fuso";
import { TIPOS_DOC_RENOVAVEIS, documentoSubstituido } from "@/lib/veiculos/despesas";
import { TIPOS_DOC_QUITAVEIS, VEICULO_AVISO_DIAS_MAX, competenciaDaDespesa, contaAcompanhaDocumento, documentoQuitado, despesaDoDocumento, diasAvisoVeiculo, documentoRenovado, mudancasDaConta, type DespesaDoDocumento } from "@/lib/veiculos/despesas";
import { contaPadraoDaEmpresa } from "@/lib/financeiro/conta-padrao";
import { acompanharValorNoRateioPagar } from "@/lib/financeiro/rateio-pagar-server";
import { categoriaPadraoId } from "@/lib/financeiro/plano-categorias-server";
import { ErroMesFechado, comMesAberto, exigirMesAberto } from "@/lib/financeiro/mes-fechado-server";

export async function diasAvisoVeiculoDaEmpresa(empresaId: string): Promise<number> {
  const c = await prisma.configuracao.findUnique({ where: { empresaId }, select: { veiculoAvisoDias: true } }).catch(() => null);
  return diasAvisoVeiculo(c?.veiculoAvisoDias);
}

/** D-43: os ids dos documentos da empresa cuja conta já foi paga (documentoQuitado): ficam fora dos avisos da frota. Só os que já podem avisar (o prazo máximo da empresa) */
async function documentosPagos(empresaId: string): Promise<string[]> {
  const docs = await prisma.veiculoDocumento.findMany({
    where: { veiculo: { empresaId }, tipo: { in: [...TIPOS_DOC_QUITAVEIS] }, contaPagarId: { not: null }, dataVencimento: { lte: hojeDiaCivil(new Date(), VEICULO_AVISO_DIAS_MAX) } },
    select: { id: true, tipo: true, dataVencimento: true, contaPagarId: true },
  });
  if (!docs.length) return [];
  const contas = await prisma.contaPagar.findMany({
    where: { empresaId, id: { in: [...new Set(docs.map((d) => d.contaPagarId!))] }, status: "PAGO_TOTAL" },
    select: { id: true, status: true, dataVencimento: true, vencimentoOriginal: true, parcelas: { select: { status: true } } },
  });
  // O vencimento que a conta cobriu: o mais tarde entre o de agora e o original (o Financeiro pode ter mudado a data para pagar)
  const maisTarde = (a: Date | null, b: Date | null) => (a && b ? (a > b ? a : b) : a ?? b);
  const porId = new Map(contas.map((c) => [c.id, { status: c.status, vencimento: maisTarde(c.dataVencimento, c.vencimentoOriginal), parcelas: c.parcelas }]));
  return docs.filter((d) => documentoQuitado(d, porId.get(d.contaPagarId!))).map((d) => d.id);
}

/** Os documentos que não avisam mais, em todas as telas: a conta paga (D-43) e o que já foi renovado (documentoSubstituido) */
export async function documentosQuitados(empresaId: string): Promise<string[]> {
  const [pagos, docs] = await Promise.all([
    documentosPagos(empresaId),
    prisma.veiculoDocumento.findMany({
      where: { veiculo: { empresaId }, tipo: { in: [...TIPOS_DOC_RENOVAVEIS] }, dataVencimento: { not: null } },
      select: { id: true, veiculoId: true, tipo: true, dataVencimento: true, veiculo: { select: { seguroVencimento: true } } },
    }),
  ]);
  const porVeiculo = new Map<string, typeof docs>();
  for (const d of docs) porVeiculo.set(d.veiculoId, [...(porVeiculo.get(d.veiculoId) ?? []), d]);
  return [...new Set([...pagos, ...docs.filter((d) => documentoSubstituido(d, porVeiculo.get(d.veiculoId)!, d.veiculo.seguroVencimento)).map((d) => d.id)])];
}

/**
 * As contas a pagar que vieram do veículo: dos documentos (seguro, IPVA, licenciamento) e das manutenções (D-44). Os dois
 * guardam o id da conta, sem FK. Um lugar só para a coluna Origem, o filtro, a planilha, o Extrato e o detalhe.
 */
export async function idsDasContasDeVeiculo(empresaId: string, contas: { in?: string[] } = {}, db: Prisma.TransactionClient | typeof prisma = prisma): Promise<string[]> {
  const where = { veiculo: { empresaId }, contaPagarId: contas.in ? { in: contas.in } : { not: null } };
  const [docs, manutencoes] = await Promise.all([
    db.veiculoDocumento.findMany({ where, select: { contaPagarId: true } }),
    db.veiculoManutencao.findMany({ where, select: { contaPagarId: true } }),
  ]);
  return [...new Set([...docs, ...manutencoes].flatMap((d) => (d.contaPagarId ? [d.contaPagarId] : [])))];
}

/** O que cada documento com conta pedia ANTES deste salvar (conta → despesa): os documentos são regravados a cada salvar */
export type DespesasDeAntes = Map<string, DespesaDoDocumento | undefined>;

/** As contas que os documentos deste veículo já tinham: a tela só pode devolver uma delas (nunca uma conta qualquer) */
export async function contasDosDocumentos(veiculoId: string | null): Promise<DespesasDeAntes> {
  if (!veiculoId) return new Map();
  const docs = await prisma.veiculoDocumento.findMany({
    where: { veiculoId, contaPagarId: { not: null } },
    select: { contaPagarId: true, tipo: true, nome: true, valor: true, dataVencimento: true, dataInicioValidade: true, veiculo: { select: { placa: true, modelo: true } } },
  });
  return new Map(docs.map((d) => [d.contaPagarId!, despesaDoDocumento(d, d.veiculo) ?? undefined]));
}

/** `aviso`: a despesa que não foi lançada nem mudada, porque o mês dela está fechado */
export interface ResultadoDespesas { criadas: number; atualizadas: number; aviso?: string }

export async function sincronizarDespesasDoVeiculo(veiculoId: string, empresaId: string, antes: DespesasDeAntes = new Map()): Promise<ResultadoDespesas> {
  const r: ResultadoDespesas = { criadas: 0, atualizadas: 0 };
  if (!(await temModulo(empresaId, "financeiro"))) return r;
  const veiculo = await prisma.veiculo.findFirst({
    where: { id: veiculoId, empresaId },
    select: { placa: true, modelo: true, documentos: { select: { id: true, tipo: true, nome: true, valor: true, dataVencimento: true, dataInicioValidade: true, contaPagarId: true } } },
  });
  if (!veiculo) return r;

  for (const doc of veiculo.documentos) {
    const despesa = despesaDoDocumento(doc, veiculo);
    if (!despesa) continue;
    try {
      await lancarDocumento(veiculoId, empresaId, doc, despesa, r, antes);
    } catch (e) {
      if (!(e instanceof ErroMesFechado)) throw e;
      r.aviso = `Despesa de ${despesa.descricao} não lançada. ${e.message}`;
    }
  }
  return r;
}

async function lancarDocumento(
  veiculoId: string, empresaId: string, doc: { id: string; contaPagarId: string | null }, despesa: DespesaDoDocumento, r: ResultadoDespesas, antes: DespesasDeAntes,
) {
  const conta = doc.contaPagarId
    ? await prisma.contaPagar.findFirst({ where: { id: doc.contaPagarId, empresaId }, select: { id: true, status: true, valorPago: true, valorTotal: true, dataVencimento: true, descricao: true } })
    : null;
  const deAntes = conta ? antes.get(conta.id) : undefined;
  if (conta && !documentoRenovado(conta, deAntes, despesa)) {
    if (!contaAcompanhaDocumento(conta)) return;
    const { valor, vencimento, descricao, competencia } = mudancasDaConta(conta, deAntes, despesa);
    if (valor === undefined && !vencimento && !descricao && competencia === undefined) return;
    await prisma.$transaction((tx) => comMesAberto(tx, empresaId, { pagar: { id: conta.id } }, async () => {
      await tx.contaPagar.update({
        where: { id: conta.id },
        data: { ...(valor !== undefined && { valorTotal: valor, saldoRestante: valor }), ...(vencimento && { dataVencimento: vencimento }), ...(descricao && { descricao }), ...(competencia !== undefined && { dataCompetencia: competencia }) },
      });
      // Rateio (P3): a conta que alguém rateou acompanha o valor novo, na proporção
      if (valor !== undefined) await acompanharValorNoRateioPagar(tx, { empresaId, contaId: conta.id, novoTotal: valor });
      await recalcularContaPagar(conta.id, tx);
    }));
    r.atualizadas++;
    return;
  }
  const dataCompetencia = competenciaDaDespesa(deAntes, despesa);
  const nova = await prisma.$transaction(async (tx) => {
    // Um salvar por vez no veículo: cada documento gera uma conta só, mesmo com dois cliques
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`veiculo-despesas:${veiculoId}`}))`;
    const atual = await tx.veiculoDocumento.findUnique({ where: { id: doc.id }, select: { contaPagarId: true } });
    if (!atual || atual.contaPagarId !== doc.contaPagarId) return null; // outro salvar regravou o documento ou já gerou a conta
    // A tela mandou o documento sem a conta que ele já tinha (salva de novo antes de recarregar): religa, não cria outra
    const iguais = await tx.contaPagar.findMany({
      where: { empresaId, fornecedor: despesa.fornecedor, descricao: despesa.descricao, valorTotal: despesa.valor, dataVencimento: despesa.vencimento, status: { not: "CANCELADO" } }, select: { id: true },
    });
    const ligadas = new Set((await tx.veiculoDocumento.findMany({ where: { contaPagarId: { in: iguais.map((x) => x.id) } }, select: { contaPagarId: true } })).map((d) => d.contaPagarId));
    const solta = iguais.find((x) => !ligadas.has(x.id));
    if (!solta) await exigirMesAberto(tx, empresaId, [dataCompetencia ?? despesa.vencimento]);
    const criada = solta ?? await tx.contaPagar.create({
      data: {
        empresaId, numero: await proximoNumeroContaPagar(empresaId, tx), fornecedor: despesa.fornecedor, descricao: despesa.descricao,
        valorTotal: despesa.valor, valorPago: 0, saldoRestante: despesa.valor, status: "PENDENTE", dataVencimento: despesa.vencimento, dataCompetencia,
        contaBancariaId: await contaPadraoDaEmpresa(empresaId, tx),
        // P2 do contas a pagar: a categoria padrão "Despesa de veículo" (sem configuração, sem categoria, como antes)
        categoriaId: await categoriaPadraoId(tx, empresaId, "VEICULO"),
      },
      select: { id: true },
    });
    await tx.veiculoDocumento.updateMany({ where: { id: doc.id }, data: { contaPagarId: criada.id } });
    return { id: criada.id, nasceu: !solta };
  });
  if (!nova?.nasceu) return;
  // Vencimento que já passou: o recálculo do Financeiro marca "Vencida"
  await recalcularContaPagar(nova.id);
  r.criadas++;
}

/** As contas dos documentos para a ficha (número, situação e se falta a categoria), de quem pode ver o Financeiro */
export async function contasDaFicha(empresaId: string, ids: (string | null)[]) {
  const validos = ids.filter((i): i is string => !!i);
  if (!validos.length) return {};
  const contas = await prisma.contaPagar.findMany({ where: { empresaId, id: { in: validos }, ...SEM_DESPESA_EXCLUIDA }, select: { id: true, numero: true, status: true, categoriaId: true, _count: { select: { rateios: true } } } });
  // Rateada, a categoria está em cada linha do rateio
  return Object.fromEntries(contas.map((c) => [c.id, { numero: c.numero, status: c.status as string, semCategoria: !c.categoriaId && !c._count.rateios }]));
}
