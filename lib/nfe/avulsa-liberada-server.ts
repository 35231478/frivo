/** A empresa pode emitir a NF-e avulsa? O CNPJ dela contra NFE_AVULSA_EMPRESAS (regra em lib/nfe/avulsa-nfe) */
import { prisma } from "@/lib/prisma";
import { nfeAvulsaLiberada } from "@/lib/nfe/avulsa-nfe";

export async function avulsaDaEmpresa(empresaId: string): Promise<boolean> {
  const lista = process.env.NFE_AVULSA_EMPRESAS;
  // Sem ninguém na lista (o normal), nem pergunta ao banco
  if (!lista?.trim()) return false;
  const e = await prisma.empresa.findUnique({ where: { id: empresaId }, select: { cnpj: true, fiscal: { select: { emitenteCnpj: true } } } });
  return nfeAvulsaLiberada(e?.fiscal?.emitenteCnpj ?? e?.cnpj, lista);
}
