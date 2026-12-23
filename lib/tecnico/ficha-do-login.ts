/**
 * Empresa nova: quem trabalha sozinho administra e atende. O app liga o login ao colaborador pelo e-mail; a ficha
 * cadastrada sem ele deixava o app sem saída. Aqui, a ficha ativa que já é desta pessoa: a do mesmo e-mail ou, sem
 * nenhuma, a do mesmo nome que ainda está sem e-mail.
 */
import { prisma } from "@/lib/prisma";

export async function fichaDoLogin(empresaId: string, u: { name?: string | null; email?: string | null }): Promise<{ id: string } | null> {
  const email = (u.email ?? "").trim();
  const nome = (u.name ?? "").trim();
  if (email) {
    const doEmail = await prisma.tecnico.findFirst({ where: { empresaId, ativo: true, email: { equals: email, mode: "insensitive" } }, select: { id: true } });
    if (doEmail) return doEmail;
  }
  if (!nome) return null;
  return prisma.tecnico.findFirst({
    where: { empresaId, ativo: true, nome: { equals: nome, mode: "insensitive" }, OR: [{ email: null }, { email: "" }] }, select: { id: true },
  });
}
