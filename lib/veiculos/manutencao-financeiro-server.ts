/**
 * D-44 (aprovado em 23/12): a manutenção do veículo no Financeiro. O botão "Lançar no financeiro" abre a Nova despesa
 * preenchida (fornecedor, categoria, valor e o veículo na descrição) e a conta criada fica ligada à manutenção.
 *
 *  - `manutencaoParaLancar`: os campos da Nova despesa, ou a conta que a manutenção já tem;
 *  - `reservarManutencao` e `ligarManutencao`: dentro da transação que cria a conta (POST /api/contas-pagar). Uma
 *    manutenção tem uma conta só, mesmo com dois cliques ou duas abas. A conta cancelada ou apagada libera o botão.
 *
 * Nada apaga nem muda a conta depois: o valor e o vencimento são do Financeiro.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil, chaveHojeBR } from "@/lib/fuso";
import { ErroConta } from "@/lib/financeiro/erro-conta";
import { categoriaPadraoId } from "@/lib/financeiro/plano-categorias-server";
import { descricaoComVeiculo } from "@/lib/veiculos/despesas";
import type { CamposDaConta } from "@/components/financeiro/lancamento/form-lancamento";

type Db = Prisma.TransactionClient | typeof prisma;

const MSG_NAO_ENCONTRADA = "Manutenção não encontrada. Ela pode ter sido excluída.";
const msgJaLancada = (numero: string) => `Esta manutenção já está no Financeiro, na conta ${numero}.`;

/** A conta da manutenção que ainda vale (a cancelada e a apagada não contam) */
const contaViva = (db: Db, empresaId: string, id: string | null) =>
  id ? db.contaPagar.findFirst({ where: { id, empresaId, status: { not: "CANCELADO" } }, select: { id: true, numero: true } }) : null;

export interface ManutencaoParaLancar {
  id: string;
  veiculo: { id: string; placa: string };
  conta: { id: string; numero: string } | null;
  campos: CamposDaConta;
}

/** null = a manutenção não é da empresa */
export async function manutencaoParaLancar(empresaId: string, id: string): Promise<ManutencaoParaLancar | null> {
  const m = await prisma.veiculoManutencao.findFirst({
    where: { id, veiculo: { empresaId } },
    select: {
      id: true, descricao: true, custo: true, dataRealizacao: true, contaPagarId: true,
      fornecedor: { select: { id: true, ativo: true, categoriaPadraoId: true } },
      veiculo: { select: { id: true, placa: true, modelo: true } },
    },
  });
  if (!m) return null;
  const fornecedor = m.fornecedor?.ativo ? m.fornecedor : null;
  const dia = chaveDiaCivil(m.dataRealizacao), hoje = chaveHojeBR();
  return {
    id: m.id, veiculo: { id: m.veiculo.id, placa: m.veiculo.placa }, conta: await contaViva(prisma, empresaId, m.contaPagarId),
    campos: {
      contraparteId: fornecedor?.id ?? "", descricao: descricaoComVeiculo(m.descricao, m.veiculo), valor: Number(m.custo ?? 0),
      // A categoria padrão "Despesa de veículo"; sem ela, a do fornecedor
      categoriaId: (await categoriaPadraoId(prisma, empresaId, "VEICULO")) ?? (await categoriaDoFornecedor(empresaId, fornecedor?.categoriaPadraoId)),
      centroCustoId: null, codigoReferencia: null, forma: null, contaBancariaId: null, observacao: null,
      // A despesa é do dia da manutenção; o vencimento sugerido nunca nasce no passado
      competencia: dia, vencimento: dia > hoje ? dia : hoje,
    },
  };
}

async function categoriaDoFornecedor(empresaId: string, id: string | null | undefined): Promise<string | null> {
  if (!id) return null;
  return (await prisma.categoriaFinanceira.findFirst({ where: { id, empresaId, ativo: true, grupo: false }, select: { id: true } }))?.id ?? null;
}

/** Trava a manutenção até o fim da transação e recusa a que já tem conta */
export async function reservarManutencao(tx: Prisma.TransactionClient, empresaId: string, id: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`veiculo-manutencao:${id}`}))`;
  const m = await tx.veiculoManutencao.findFirst({ where: { id, veiculo: { empresaId } }, select: { contaPagarId: true } });
  if (!m) throw new ErroConta(404, MSG_NAO_ENCONTRADA);
  const conta = await contaViva(tx, empresaId, m.contaPagarId);
  if (conta) throw new ErroConta(409, msgJaLancada(conta.numero));
}

export const ligarManutencao = (tx: Prisma.TransactionClient, id: string, contaPagarId: string) =>
  tx.veiculoManutencao.update({ where: { id }, data: { contaPagarId } });
