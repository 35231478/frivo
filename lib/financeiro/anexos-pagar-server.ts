/**
 * ANEXOS DA DESPESA (Contas a pagar, P5; docs/contas-pagar/p5-anexo.md) — servidor. O mesmo desenho dos anexos da
 * receita (lib/financeiro/anexos-receber-server.ts): a empresa vem sempre da sessão, a conta e o anexo são conferidos
 * por ela (outra empresa = 404) e o arquivo segue lib/arquivos. As regras puras (tipos, limite, avisos) são as mesmas,
 * de lib/financeiro/anexos-receber.ts.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { AnexoReceberView } from "@/lib/financeiro/anexos-receber";

/** O que a lista mostra (sem o arquivo) */
export const SELECT_ANEXO_PAGAR = {
  id: true, nome: true, tipo: true, tamanho: true, criadoEm: true, contaPagarId: true,
} satisfies Prisma.ContaPagarAnexoSelect;

/** O que servir o arquivo precisa (do banco ou do armazenamento) */
export const SELECT_ARQUIVO_ANEXO_PAGAR = { nome: true, tipo: true, tamanho: true, conteudo: true, chaveArquivo: true } satisfies Prisma.ContaPagarAnexoSelect;

type LinhaAnexo = { id: string; nome: string; tipo: string; tamanho: number; criadoEm: Date; contaPagarId: string };

export const anexoPagarParaView = (a: LinhaAnexo, doLancamento = false): AnexoReceberView => ({
  id: a.id, nome: a.nome, tipo: a.tipo, tamanho: a.tamanho, criadoEm: a.criadoEm, contaId: a.contaPagarId,
  ...(doLancamento && { doLancamento: true }),
});

/** A conta da empresa (qualquer situação: o comprovante de pagamento vem depois, e a cancelada guarda o registro) */
export function contaPagarParaAnexos(empresaId: string, id: string) {
  return prisma.contaPagar.findFirst({ where: { id, empresaId }, select: { id: true, numero: true, lancamentoId: true } });
}

/** Os anexos da conta, na ordem em que entraram */
export async function anexosDaContaPagar(empresaId: string, contaId: string): Promise<AnexoReceberView[]> {
  const ls = await prisma.contaPagarAnexo.findMany({
    where: { contaPagarId: contaId, empresaId }, select: SELECT_ANEXO_PAGAR, orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
  });
  return ls.map((a) => anexoPagarParaView(a));
}

/** Para o detalhe: os da conta e, na parcela, os do lançamento (marcados como do lançamento) */
export async function anexosDoDetalhePagar(empresaId: string, contaId: string, lancamentoId: string | null): Promise<AnexoReceberView[]> {
  const [proprios, doLancamento] = await Promise.all([
    anexosDaContaPagar(empresaId, contaId),
    lancamentoId && lancamentoId !== contaId ? anexosDaContaPagar(empresaId, lancamentoId) : Promise.resolve([]),
  ]);
  return [...proprios, ...doLancamento.map((a) => ({ ...a, doLancamento: true }))];
}
