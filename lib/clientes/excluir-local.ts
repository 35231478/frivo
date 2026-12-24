import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { esquecerAnexosExcluidos } from "@/lib/anexos-excluidos-server";
import { vinculosDoRegistro } from "@/lib/cadastros/vinculos";

/**
 * Excluir de vez um local do cliente, como nos outros cadastros: só quando nada aponta para ele, nem no histórico. Em
 * uso, diz onde e o caminho é inativar. O principal não se exclui (o cliente ficaria sem local).
 */
export interface PreviaExcluirLocal { podeExcluir: boolean; motivo: string | null; podeInativar: boolean }

const MSG_PRINCIPAL = "Este é o local principal. Torne outro local o principal antes de excluir.";
const CAMINHO_INATIVAR = "Para tirar o local das novas escolhas, inative.";
const juntar = (p: string[]) => (p.length <= 1 ? p.join("") : `${p.slice(0, -1).join(", ")} e ${p[p.length - 1]}`);

export async function previaExcluirLocal(id: string, empresaId: string): Promise<PreviaExcluirLocal | null> {
  const u = await prisma.unidade.findFirst({ where: { id, empresaId }, select: { principal: true, ativo: true } });
  if (!u) return null;
  if (u.principal) return { podeExcluir: false, motivo: MSG_PRINCIPAL, podeInativar: false };
  const usos = await vinculosDoRegistro("unidade", id);
  if (!usos.length) return { podeExcluir: true, motivo: null, podeInativar: false };
  return { podeExcluir: false, motivo: `Em uso: ${juntar(usos.map((x) => x.rotulo))}.`, podeInativar: u.ativo };
}

export async function excluirLocal(id: string, empresaId: string): Promise<{ ok: true } | { ok: false; status: number; erro: string }> {
  const p = await previaExcluirLocal(id, empresaId);
  if (!p) return { ok: false, status: 404, erro: "Local não encontrado. Atualize a página." };
  if (!p.podeExcluir) return { ok: false, status: 409, erro: `${p.motivo ?? "Em uso."}${p.podeInativar ? ` ${CAMINHO_INATIVAR}` : ""}` };
  try {
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.unidade.deleteMany({ where: { id, empresaId, principal: false } });
      if (count) await esquecerAnexosExcluidos(tx, empresaId, [{ origem: "UNIDADE", ids: [id] }]);
    });
  } catch (e) {
    // Passou a ser usado entre a conferência e a exclusão
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2003") return { ok: false, status: 409, erro: `Em uso. ${CAMINHO_INATIVAR}` };
    throw e;
  }
  return { ok: true };
}
