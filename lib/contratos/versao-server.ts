/**
 * Duas pessoas no mesmo contrato (FX-12): a edição só grava se o contrato ainda é o que a tela abriu. A versão é uma
 * conta sobre o que o formulário grava (campos, itens e locais), e não a data da última gravação: trocar o vendedor ou o status,
 * que o formulário não grava, não barra quem está editando.
 */
import { createHash } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";

type Db = PrismaClient | Prisma.TransactionClient;

export const MSG_CONTRATO_MUDOU = "O contrato foi alterado por outra pessoa enquanto estava aberto. Recarregue para ver a versão atual.";

/** Fora da conta: o que muda por outro caminho e o formulário não regrava */
const FORA = new Set(["atualizadoEm", "criadoEm", "status", "vendedorId", "reajusteAdiadoAte", "materiaisCampoDesde", "documento", "tabelaPrecoId", "valorTotal"]);

export async function versaoDoContrato(db: Db, id: string): Promise<string> {
  const c = await db.contrato.findUniqueOrThrow({
    where: { id },
    include: {
      itens: { orderBy: [{ ordem: "asc" }, { criadoEm: "asc" }], select: { descricao: true, quantidade: true, valorUnitario: true, servicoId: true } },
      unidades: { select: { unidadeId: true }, orderBy: { unidadeId: "asc" } },
    },
  });
  const campos = Object.entries(c).filter(([k]) => !FORA.has(k)).sort(([a], [b]) => a.localeCompare(b));
  return createHash("sha1").update(JSON.stringify(campos)).digest("hex");
}
