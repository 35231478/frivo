/** A chave Pix do fornecedor (lib/financeiro/chave-pix): a da última conta dele que tem uma */
import { prisma } from "@/lib/prisma";
import { chaveDoDestino } from "@/lib/financeiro/chave-pix";

export async function ultimaChavePix(empresaId: string, fornecedorId: string): Promise<string | null> {
  const c = await prisma.contaPagar.findFirst({
    where: { empresaId, fornecedorId, reembolsoTipo: null, status: { not: "CANCELADO" }, pagamentoDestino: { path: ["forma"], equals: "PIX" } },
    orderBy: { criadoEm: "desc" }, select: { pagamentoDestino: true },
  });
  return chaveDoDestino(c?.pagamentoDestino);
}
