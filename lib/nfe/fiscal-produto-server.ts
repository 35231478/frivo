/**
 * NF-e de produto (PR1): o lado do servidor do cadastro fiscal — as naturezas padrão de cada empresa e a conferência
 * "qual regra vale" (a mesma conta que a emissão vai usar no PR3). Tudo na empresa da sessão.
 */
import { prisma } from "@/lib/prisma";
import {
  NATUREZAS_PADRAO, tributacaoDoItem, type NaturezaDaRegra, type ProdutoDaRegra, type RegraFiscal,
} from "@/lib/nfe/fiscal-produto";

/** A empresa sem nenhuma natureza (nem inativa) recebe as padrão. Quem já mexeu na lista não recebe de novo. */
export async function garantirNaturezas(empresaId: string) {
  if (await prisma.naturezaOperacao.count({ where: { empresaId } })) return;
  await prisma.naturezaOperacao.createMany({
    data: NATUREZAS_PADRAO.map((n) => ({ empresaId, ...n })), skipDuplicates: true,
  });
}

const SELECT_REGRA = {
  id: true, nome: true, ativo: true, prioridade: true, naturezaId: true, produtoId: true, ncm: true, cfop: true, csosn: true,
  aliquotaCreditoSn: true, cstPis: true, cstCofins: true, ibscbsClassTrib: true, observacao: true,
} as const;

/** As regras ativas da empresa, no formato da conta pura (decimal vira número). */
export async function regrasDaEmpresa(empresaId: string): Promise<RegraFiscal[]> {
  const rs = await prisma.regraFiscalProduto.findMany({ where: { empresaId, ativo: true }, select: SELECT_REGRA });
  return rs.map((r) => ({ ...r, aliquotaCreditoSn: r.aliquotaCreditoSn == null ? null : Number(r.aliquotaCreditoSn) }));
}

export type ConferenciaRegra =
  | { ok: true; produto: ProdutoDaRegra; natureza: NaturezaDaRegra; tributacao: Extract<ReturnType<typeof tributacaoDoItem>, { ok: true }>["tributacao"] }
  | { ok: false; status: number; erro: string; corrigir?: "produto" | "regra"; produtoNome?: string };

/**
 * Qual regra vale para o produto na natureza, dentro ou fora do estado. Produto ou natureza de outra empresa = não
 * encontrado (nunca diz que existe).
 */
export async function conferirRegra(empresaId: string, produtoId: string, naturezaId: string, dentroDoEstado: boolean): Promise<ConferenciaRegra> {
  const [produto, natureza] = await Promise.all([
    prisma.produto.findFirst({ where: { id: produtoId, empresaId }, select: { id: true, nome: true, ncm: true } }),
    prisma.naturezaOperacao.findFirst({ where: { id: naturezaId, empresaId }, select: { id: true, nome: true, cfopDentroEstado: true, cfopForaEstado: true } }),
  ]);
  if (!produto) return { ok: false, status: 404, erro: "Produto não encontrado. Atualize a página." };
  if (!natureza) return { ok: false, status: 404, erro: "Natureza de operação não encontrada. Atualize a página." };
  const r = tributacaoDoItem(await regrasDaEmpresa(empresaId), produto, natureza, dentroDoEstado);
  if (!r.ok) return { ok: false, status: 422, erro: r.motivo, corrigir: r.corrigir, produtoNome: produto.nome };
  return { ok: true, produto, natureza, tributacao: r.tributacao };
}
