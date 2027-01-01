/**
 * A nota traz o CNPJ de um fornecedor que a empresa já cadastrou só com o nome: o cadastro ganha o CNPJ, em vez de nascer
 * outro com o mesmo nome (a compra ficava num e a nota no outro). Vale só com UM cadastro ativo, sem CPF/CNPJ, que não é
 * de um cliente, e o nome ou a razão social igual ao da nota. Empresa SEMPRE a de quem chama.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveNome } from "@/lib/importacao/motor";

type Db = Prisma.TransactionClient | typeof prisma;

export async function darDocumentoAoFornecedorPeloNome(db: Db, empresaId: string, documento: string, nomes: readonly (string | null | undefined)[]): Promise<boolean> {
  const daNota = new Set(nomes.map((n) => chaveNome(n ?? "")).filter((n) => n.length >= 3));
  if (!daNota.size) return false;
  const semDocumento = { empresaId, ativo: true, clienteId: null, OR: [{ documento: null }, { documento: "" }] } satisfies Prisma.FornecedorWhereInput;
  const iguais = (await db.fornecedor.findMany({ where: semDocumento, select: { id: true, nome: true, razaoSocial: true } }))
    .filter((f) => daNota.has(chaveNome(f.nome)) || daNota.has(chaveNome(f.razaoSocial ?? "")));
  if (iguais.length !== 1) return false;
  return (await db.fornecedor.updateMany({ where: { ...semDocumento, id: iguais[0].id }, data: { documento } })).count === 1;
}
