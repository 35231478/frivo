import { prisma } from "@/lib/prisma";

/**
 * Os e-mails CONFIRMADOS dos colaboradores da página: o login daquele e-mail existe, está ativo e já entrou. O convite
 * chega nesse endereço e é por ele que a pessoa cria a senha, então quem entrou confirmou o e-mail. Em minúsculas.
 */
export async function emailsConfirmados(empresaId: string, emails: (string | null)[]): Promise<Set<string>> {
  const lista = [...new Set(emails.map((e) => e?.trim().toLowerCase()).filter((e): e is string => !!e))];
  if (!lista.length) return new Set();
  const logins = await prisma.usuario.findMany({
    where: { empresaId, ativo: true, ultimoAcesso: { not: null }, email: { in: lista, mode: "insensitive" } }, select: { email: true },
  });
  return new Set(logins.map((l) => l.email.trim().toLowerCase()));
}
