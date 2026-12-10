/**
 * ANEXOS DA RECEITA (Contas a receber, PR 5) — servidor. A empresa vem sempre da sessão: a conta e o anexo são
 * conferidos por ela (outra empresa = 404). O arquivo segue lib/arquivos (fora do banco; sem armazenamento, no banco
 * e pendente). As regras puras (tipos, limite, avisos) ficam em lib/financeiro/anexos-receber.ts.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { AnexoReceberView } from "@/lib/financeiro/anexos-receber";

/** O que a lista mostra (sem o arquivo) */
export const SELECT_ANEXO_RECEBER = {
  id: true, nome: true, tipo: true, tamanho: true, criadoEm: true, contaReceberId: true,
} satisfies Prisma.ContaReceberAnexoSelect;

/** O que servir o arquivo precisa (do banco ou do armazenamento) */
export const SELECT_ARQUIVO_ANEXO_RECEBER = { nome: true, tipo: true, tamanho: true, conteudo: true, chaveArquivo: true } satisfies Prisma.ContaReceberAnexoSelect;

type LinhaAnexo = { id: string; nome: string; tipo: string; tamanho: number; criadoEm: Date; contaReceberId: string };

export const anexoParaView = (a: LinhaAnexo, doLancamento = false): AnexoReceberView => ({
  id: a.id, nome: a.nome, tipo: a.tipo, tamanho: a.tamanho, criadoEm: a.criadoEm, contaId: a.contaReceberId,
  ...(doLancamento && { doLancamento: true }),
});

/**
 * A conta da empresa que pode ter anexos: a excluída não (sai das listas e da gaveta, como no PUT e no GET da conta);
 * a cancelada, a recebida e o lançamento parcelado sim (o comprovante vem depois, e o registro continua).
 */
export function contaParaAnexos(empresaId: string, id: string) {
  return prisma.contaReceber.findFirst({ where: { id, empresaId, excluidaEm: null }, select: { id: true, numero: true } });
}

/** Os anexos da conta, na ordem em que entraram */
export async function anexosDaConta(empresaId: string, contaId: string): Promise<AnexoReceberView[]> {
  const ls = await prisma.contaReceberAnexo.findMany({
    where: { contaReceberId: contaId, empresaId }, select: SELECT_ANEXO_RECEBER, orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
  });
  return ls.map((a) => anexoParaView(a));
}

/** Para a gaveta: os da conta e, na parcela, os do lançamento (marcados como do lançamento) */
export async function anexosDaGaveta(empresaId: string, contaId: string, lancamentoId: string | null): Promise<AnexoReceberView[]> {
  const [proprios, doLancamento] = await Promise.all([
    anexosDaConta(empresaId, contaId),
    lancamentoId ? anexosDaConta(empresaId, lancamentoId) : Promise.resolve([]),
  ]);
  return [...proprios, ...doLancamento.map((a) => ({ ...a, doLancamento: true }))];
}
