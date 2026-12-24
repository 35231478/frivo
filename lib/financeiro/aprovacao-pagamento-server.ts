/**
 * Aprovar pagamento, no servidor (as regras: lib/financeiro/aprovacao-pagamento). A aprovação guarda a BASE do que foi
 * aprovado (valor, quem recebe, dados de pagamento). A baixa compara a base com a conta como está: mudou por qualquer
 * caminho (Editar, lote, repetição, nota), não vale mais. `voltarParaAprovacao` grava a volta e a linha no histórico.
 */
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ErroConta } from "@/lib/financeiro/erro-conta";
import { motivoSemAprovacao, type SituacaoAprovacao } from "@/lib/financeiro/aprovacao-pagamento";
import { PAGAMENTOS_COM_ENCARGO, valorLancadoPagar } from "@/lib/financeiro/pagamento-pagar";
import { registrarEventoCP } from "@/lib/financeiro/conta-pagar-evento-server";

type Db = Prisma.TransactionClient | typeof prisma;

/** Os campos da conta que a aprovação olha */
export const SELECT_APROVACAO = {
  status: true, saldoRestante: true, valorTotal: true, aprovacao: true, aprovacaoBase: true,
  fornecedorId: true, tecnicoId: true, fornecedor: true, fornecedorCnpj: true,
  formaPagamento: true, banco: true, linhaDigitavel: true, codigoBarrasBoleto: true, pagamentoDestino: true,
  pagamentos: PAGAMENTOS_COM_ENCARGO,
} satisfies Prisma.ContaPagarSelect;
export type ContaDaAprovacao = Prisma.ContaPagarGetPayload<{ select: typeof SELECT_APROVACAO }>;

const resumir = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex").slice(0, 24);

/**
 * "valor.quemRecebe.dadosDePagamento": o valor em centavos (sem os juros e o desconto do pagamento, que não mudam o que
 * foi aprovado) e os outros dois resumidos num código, para a chave Pix não ficar gravada outra vez
 */
export function baseDaAprovacao(c: Omit<ContaDaAprovacao, "aprovacao" | "aprovacaoBase" | "status" | "saldoRestante">): string {
  return [
    Math.round(valorLancadoPagar(c) * 100),
    resumir(c.fornecedorId ?? c.tecnicoId ?? [c.fornecedor, c.fornecedorCnpj]),
    resumir([c.formaPagamento, c.banco || null, c.linhaDigitavel, c.codigoBarrasBoleto, c.pagamentoDestino]),
  ].join(".");
}

/** O que mudou desde a decisão, para o histórico */
export function oQueVoltou(antes: string | null, agora: string): string {
  const a = (antes ?? "").split("."), b = agora.split(".");
  const partes = ["o valor", "quem recebe", "os dados de pagamento"].filter((_, i) => a[i] !== b[i]);
  const lista = partes.length > 1 ? `${partes.slice(0, -1).join(", ")} e ${partes.at(-1)}` : partes[0] ?? "a conta";
  return partes.length > 1 || partes[0] === "os dados de pagamento" ? `Mudaram ${lista}` : `Mudou ${lista}`;
}

const emAberto = (c: { status: string; saldoRestante: unknown }) => c.status !== "CANCELADO" && c.status !== "PAGO_TOTAL" && Number(c.saldoRestante) > 0;

/** A situação da conta agora (null = a empresa não exige, ou não há mais o que aprovar) */
export function situacaoAprovacao(exige: boolean, c: ContaDaAprovacao): SituacaoAprovacao | null {
  if (!exige || !emAberto(c)) return null;
  return c.aprovacao && c.aprovacaoBase === baseDaAprovacao(c) ? (c.aprovacao as SituacaoAprovacao) : "AGUARDANDO";
}

/** A empresa exige aprovação? (Configurações › Aprovar pagamento; nasce desligada) */
export async function exigeAprovacao(empresaId: string, db: Db = prisma): Promise<boolean> {
  return (await db.configuracao.findUnique({ where: { empresaId }, select: { pagarExigeAprovacao: true } }))?.pagarExigeAprovacao ?? false;
}

/** A trava da baixa, com a conta já travada na transação: só a aprovada passa. Vale para todo caminho que paga */
export async function exigirAprovada(tx: Prisma.TransactionClient, empresaId: string, contaId: string): Promise<void> {
  if (!(await exigeAprovacao(empresaId, tx))) return;
  const c = await tx.contaPagar.findFirst({ where: { id: contaId, empresaId }, select: { numero: true, ...SELECT_APROVACAO } });
  const motivo = c && motivoSemAprovacao(situacaoAprovacao(true, c));
  if (motivo) throw new ErroConta(409, `Conta ${c.numero}: ${motivo.charAt(0).toLowerCase()}${motivo.slice(1)}`, { codigo: "SEM_APROVACAO" });
}

/**
 * As decididas que mudaram desde então voltam a aguardar, com a linha no histórico. As rotas de edição chamam na própria
 * transação (`ids`, `usuarioId`); a lista chama sem `ids`, para pegar o que mudou por outro caminho.
 */
export async function voltarParaAprovacao(empresaId: string, o: { ids?: string[]; usuarioId?: string | null } = {}, db: Db = prisma): Promise<number> {
  if (!(await exigeAprovacao(empresaId, db))) return 0;
  const contas = await db.contaPagar.findMany({
    where: { empresaId, aprovacao: { not: null }, status: { notIn: ["CANCELADO", "PAGO_TOTAL"] }, ...(o.ids && { id: { in: o.ids } }) },
    select: { id: true, ...SELECT_APROVACAO },
  });
  let n = 0;
  for (const c of contas) {
    const agora = baseDaAprovacao(c);
    if (c.aprovacaoBase === agora) continue;
    // Pela base lida: duas telas ao mesmo tempo gravam uma volta só
    const r = await db.contaPagar.updateMany({
      where: { id: c.id, empresaId, aprovacaoBase: c.aprovacaoBase, aprovacao: c.aprovacao },
      data: { aprovacao: null, aprovacaoBase: null, aprovacaoEm: null, aprovacaoPorId: null, aprovacaoMotivo: null },
    });
    if (!r.count) continue;
    n += 1;
    await registrarEventoCP({ empresaId, contaPagarId: c.id, tipo: "VOLTOU_APROVACAO", detalhe: oQueVoltou(c.aprovacaoBase, agora), usuarioId: o.usuarioId ?? null }, db);
  }
  return n;
}
