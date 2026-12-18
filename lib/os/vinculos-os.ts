import { prisma } from "@/lib/prisma";

/**
 * SEG-07: o LOCAL e o RESPONSÁVEL da OS chegam do corpo da requisição como ids. Antes eram gravados sem conferir:
 * um local de outro cliente (ou de outra empresa) aparecia na OS, no relatório e no portal desse cliente; um usuário
 * de outra empresa virava o responsável. Agora:
 *  - o local tem de ser da empresa e do cliente da OS;
 *  - o responsável tem de ser usuário ativo da empresa.
 * O que a OS já tem continua aceito do jeito que está (`atual`): um local antigo ou um responsável inativado não
 * travam a edição de outro campo. Devolve a mensagem do campo, ou null quando está certo.
 */
export async function erroDoLocalDaOs(empresaId: string, clienteId: string, unidadeId: string | null | undefined, atual?: string | null) {
  if (!unidadeId || unidadeId === atual) return null;
  const ok = await prisma.unidade.count({ where: { id: unidadeId, empresaId, clienteId } });
  return ok ? null : "Local inválido: escolha um local deste cliente.";
}

export async function erroDoResponsavelDaOs(empresaId: string, responsavelId: string | null | undefined, atual?: string | null) {
  if (!responsavelId || responsavelId === atual) return null;
  const ok = await prisma.usuario.count({ where: { id: responsavelId, empresaId, ativo: true } });
  return ok ? null : "Responsável inválido: escolha um usuário ativo da empresa.";
}
