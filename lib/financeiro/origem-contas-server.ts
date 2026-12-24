/**
 * De onde vem cada valor dos relatórios que partem das contas (o previsto do Fluxo de caixa e a DRE pelo vencimento): a
 * descrição, o cliente ou fornecedor, o centro de custo e o link da conta. Sempre só da empresa.
 */
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil, periodoDiaCivil } from "@/lib/fuso";
import { hrefContaReceber } from "@/lib/financeiro/conta-receber-gestao";
import { fornecedorDaConta } from "@/lib/financeiro/fornecedor";
import { hrefContaPagar } from "@/lib/financeiro/movimentos";
import type { Db } from "@/lib/financeiro/movimentos-server";
import type { MovimentoDaConta } from "@/lib/financeiro/dre-centros-server";
import type { MovimentoComOrigem, OrigemLancamento } from "@/lib/financeiro/centros-lancamentos";
import { PAGAR_NO_PREVISTO, RECEBER_NO_PREVISTO } from "@/lib/financeiro/fluxo-caixa-server";
import { idsDe } from "@/lib/leitura-direta";
import { lerContasPagar, lerContasReceber } from "@/lib/financeiro/leitura-direta";
import { nomeDoCliente } from "@/lib/financeiro/sem-cliente";

type Receber = { id: string; numero: string; descricao: string; valor: unknown; cliente: { nome: string; nomeFantasia: string | null } | null };
type Pagar = { id: string; numero: string; descricao: string; valorTotal: unknown } & Parameters<typeof fornecedorDaConta>[0];
const origemReceber = (c: Receber): OrigemLancamento => ({
  lista: "receber", contaId: c.id, numero: c.numero, descricao: c.descricao, nome: nomeDoCliente(c.cliente), href: hrefContaReceber(c.id), valorConta: Number(c.valor),
});
const origemPagar = (c: Pagar): OrigemLancamento => ({
  lista: "pagar", contaId: c.id, numero: c.numero, descricao: c.descricao, nome: fornecedorDaConta(c).nome, href: hrefContaPagar(c.id), valorConta: Number(c.valorTotal),
});

/** A origem e o centro de custo de cada conta já lida, por "lista:id" */
export function origensDasContas(rs: readonly (Receber & { centroCustoId: string | null })[], ps: readonly (Pagar & { centroCustoId: string | null })[]): Map<string, { origem: OrigemLancamento; centroCustoId: string | null }> {
  return new Map([
    ...rs.map((c) => [`receber:${c.id}`, { origem: origemReceber(c), centroCustoId: c.centroCustoId }] as const),
    ...ps.map((c) => [`pagar:${c.id}`, { origem: origemPagar(c), centroCustoId: c.centroCustoId }] as const),
  ]);
}

/**
 * A DRE por Vencimento (caixa): cada conta na data do vencimento, pelo valor dela, paga ou não. As mesmas contas do
 * previsto do Fluxo de caixa: a cancelada, a perda, a renegociada e o lançamento parcelado (contam as parcelas) ficam fora.
 */
export async function contasPorVencimento(empresaId: string, dias: { de: string; ate: string }, db: Db = prisma): Promise<MovimentoDaConta[]> {
  const dataVencimento = periodoDiaCivil(dias.de, dias.ate);
  const [rs, ps] = await Promise.all([
    idsDe(db.contaReceber.findMany({ where: { empresaId, excluidaEm: null, status: { in: [...RECEBER_NO_PREVISTO] }, dataVencimento }, select: { id: true } })).then((ids) => lerContasReceber(empresaId, ids, db)),
    idsDe(db.contaPagar.findMany({ where: { empresaId, status: { in: [...PAGAR_NO_PREVISTO] }, dataVencimento }, select: { id: true } })).then((ids) => lerContasPagar(empresaId, ids, db)),
  ]);
  const item = (lista: "receber" | "pagar", c: { id: string; dataVencimento: Date | null; categoriaId: string | null; centroCustoId: string | null }, origem: OrigemLancamento): MovimentoDaConta => ({
    m: { tipo: lista === "receber" ? "ENTRADA" : "SAIDA", dia: chaveDiaCivil(c.dataVencimento!), valor: origem.valorConta, categoriaId: c.categoriaId, centroCustoId: c.centroCustoId, origem } as MovimentoComOrigem,
    conta: { lista, id: c.id },
  });
  return [...rs.map((c) => item("receber", c, origemReceber(c))), ...ps.map((c) => item("pagar", c, origemPagar(c)))];
}
