/**
 * O técnico de quem está usando o app: o gravado na sessão no login (mesmo e-mail) ou, para quem foi
 * ligado depois do login, o encontrado agora pelo e-mail. Sem técnico = sem "Meu dia".
 */
import type { Session } from "next-auth";
import { prisma } from "@/lib/prisma";
import { tecnicoDoUsuario } from "@/lib/tecnico/escopo";

export async function tecnicoDaSessao(session: Session) {
  const { empresaId, tecnicoId, email } = session.user;
  if (tecnicoId) {
    const t = await prisma.tecnico.findFirst({ where: { id: tecnicoId, empresaId, ativo: true }, select: { id: true, nome: true } });
    if (t) return t;
  }
  return tecnicoDoUsuario(empresaId, email);
}

/**
 * Varredura g1-50: a frase curta; o porquê (o e-mail no cadastro) vai no (i) ao lado, no Meu dia e na Agenda
 * (PORQUE_SEM_TECNICO em components/tecnico/meu-dia: este arquivo é do servidor)
 */
export const MSG_SEM_TECNICO = "Seu usuário não está ligado a um colaborador ativo. Fale com o escritório.";
