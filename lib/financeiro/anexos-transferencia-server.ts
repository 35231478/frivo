/**
 * ANEXO DA TRANSFERÊNCIA ENTRE CONTAS (o comprovante), servidor. O mesmo desenho dos anexos da despesa
 * (lib/financeiro/anexos-pagar-server.ts): a empresa vem sempre da sessão, a transferência e o anexo são conferidos por
 * ela (outra empresa = 404) e o arquivo segue lib/arquivos. Tipos, limite e avisos: lib/financeiro/anexos-receber.ts.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { AnexoReceberView } from "@/lib/financeiro/anexos-receber";

/** O que a lista mostra (sem o arquivo) */
export const SELECT_ANEXO_TRANSFERENCIA = {
  id: true, nome: true, tipo: true, tamanho: true, criadoEm: true, transferenciaId: true,
} satisfies Prisma.TransferenciaContaAnexoSelect;

/** O que servir o arquivo precisa (do banco ou do armazenamento) */
export const SELECT_ARQUIVO_ANEXO_TRANSFERENCIA = { nome: true, tipo: true, tamanho: true, conteudo: true, chaveArquivo: true } satisfies Prisma.TransferenciaContaAnexoSelect;

export const anexoTransferenciaParaView = (a: { id: string; nome: string; tipo: string; tamanho: number; criadoEm: Date; transferenciaId: string }): AnexoReceberView => ({
  id: a.id, nome: a.nome, tipo: a.tipo, tamanho: a.tamanho, criadoEm: a.criadoEm, contaId: a.transferenciaId,
});

/** A transferência da empresa (a excluída não tem mais tela: 404) */
export function transferenciaParaAnexos(empresaId: string, id: string) {
  return prisma.transferenciaConta.findFirst({ where: { id, empresaId, excluidaEm: null }, select: { id: true } });
}

/** Os anexos da transferência, na ordem em que entraram */
export async function anexosDaTransferencia(empresaId: string, transferenciaId: string): Promise<AnexoReceberView[]> {
  const ls = await prisma.transferenciaContaAnexo.findMany({
    where: { transferenciaId, empresaId }, select: SELECT_ANEXO_TRANSFERENCIA, orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
  });
  return ls.map(anexoTransferenciaParaView);
}
