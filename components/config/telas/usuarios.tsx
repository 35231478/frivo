import { UsuariosTela } from "@/components/cadastros/telas/usuarios";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/** Cadastro padronizado (lib/cadastros): travas de acesso em lib/cadastros/especificos.ts. */
export async function TelaUsuarios() {
  const session = await auth();
  // Y11: o app do técnico liga usuário e técnico pelo E-MAIL (lib/tecnico/escopo.ts). Um usuário
  // com papel Técnico sem técnico ativo nesse e-mail cai no sistema comum "vazio" — a tela avisa.
  const tecnicos = session?.user?.empresaId
    ? await prisma.tecnico.findMany({ where: { empresaId: session.user.empresaId, ativo: true, email: { not: null } }, select: { email: true } })
    : [];
  const emailsTecnicos = tecnicos.map((t) => t.email!.trim().toLowerCase()).filter(Boolean);
  return (
    <div data-tela-cadastro-lista>
      <UsuariosTela titulo="Usuários" usuarioAtualId={session?.user?.id ?? ""} emailsTecnicos={emailsTecnicos} />
    </div>
  );
}
