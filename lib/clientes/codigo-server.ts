/**
 * O código do cadastro (23/12, como no Conta Azul): digitado pela pessoa, opcional e sem repetir na empresa, seja cliente
 * ou só fornecedor (a tela é uma só). Não diferencia maiúsculas de minúsculas.
 */
import { prisma } from "@/lib/prisma";

/** A frase do campo Código quando ele já é de outro cadastro da empresa; null = livre */
export async function erroCodigoRepetido(empresaId: string, codigo: string, exceto?: { tipo: "cliente" | "fornecedor"; id: string }): Promise<string | null> {
  const igual = { equals: codigo.trim(), mode: "insensitive" as const };
  const [c, f] = await Promise.all([
    prisma.cliente.findFirst({
      // O fornecedor que está virando cliente não disputa o código com ele mesmo
      where: { empresaId, codigo: igual, ...(exceto?.tipo === "cliente" && { id: { not: exceto.id } }) },
      select: { nome: true, nomeFantasia: true },
    }),
    // Ligado a um cliente, vale o código do cliente
    prisma.fornecedor.findFirst({ where: { empresaId, clienteId: null, codigo: igual, ...(exceto?.tipo === "fornecedor" && { id: { not: exceto.id } }) }, select: { nome: true } }),
  ]);
  const nome = c ? c.nomeFantasia || c.nome : f?.nome;
  return nome ? `Código já usado no cadastro ${nome}.` : null;
}
