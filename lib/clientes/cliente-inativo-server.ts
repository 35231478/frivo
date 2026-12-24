import { prisma } from "@/lib/prisma";
import { nomeExibido } from "@/lib/clientes/nome-exibido";

/** Documento novo (OS, orçamento, contrato) para cliente inativo é recusado. O que já existe segue até o fim. null = pode */
export async function erroClienteInativo(empresaId: string, clienteId: string | null | undefined): Promise<string | null> {
  if (!clienteId) return null;
  const c = await prisma.cliente.findFirst({ where: { id: clienteId, empresaId, ativo: false }, select: { nome: true, nomeFantasia: true } });
  return c ? `Cliente inativo: ${nomeExibido(c)}. Reative o cadastro para continuar.` : null;
}
