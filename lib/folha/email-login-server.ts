import { prisma } from "@/lib/prisma";
import type { Permissoes } from "@/lib/permissoes";
import { loginDoAppDoColaborador } from "@/lib/colaborador/login-vinculado";
import { conferirTrocaEmailDoLogin } from "@/lib/colaborador/perfil-do-login";
import { emailDeLoginEmUso, MSG_EMAIL_LOGIN_EM_USO, normalizarEmailLogin } from "@/lib/acesso/email-unico";
import type { Analise, StatusLinha } from "@/lib/folha/importacao";

/**
 * SEG-20 (varredura de segurança 18/12): a planilha da folha também troca o e-mail do colaborador, e o e-mail do
 * colaborador com acesso ao app é o login dele. A mesma regra da ficha e da importação de colaboradores (SEG-02):
 * - trocar o e-mail de quem tem login exige "Configurações › gerenciar" e nenhum acesso do login além dos de quem
 *   importa (conferirTrocaEmailDoLogin);
 * - o e-mail novo não pode ser login de outro usuário.
 * A linha que não passa vira erro (na prévia e de novo no confirmar, que reanalisa o arquivo) e o resumo é refeito.
 * Linhas novas e linhas sem troca de e-mail não mudam.
 */
export async function conferirEmailsDoLoginNaFolha(analise: Analise, empresaId: string, ator: { role?: string; permissoes: Permissoes }): Promise<Analise> {
  const candidatas = analise.linhas.filter((l) => l.status === "atualizar" && l.existenteId && l.dados?.email);
  if (!candidatas.length) return analise;
  for (const l of candidatas) {
    const novo = normalizarEmailLogin(l.dados!.email);
    const t = await prisma.tecnico.findFirst({ where: { id: l.existenteId!, empresaId }, select: { email: true } });
    if (!t || !novo || novo === normalizarEmailLogin(t.email)) continue;
    const { login } = await loginDoAppDoColaborador(prisma, empresaId, l.existenteId!, t.email);
    if (!login) continue;
    const recusa = (await conferirTrocaEmailDoLogin(empresaId, ator, login.id))
      ?? ((await emailDeLoginEmUso(novo, login.id)) ? MSG_EMAIL_LOGIN_EM_USO : null);
    if (recusa) {
      l.erros.push(`E-mail: ${recusa}`);
      l.status = "erro";
    }
  }
  const conta = (s: StatusLinha) => analise.linhas.filter((l) => l.status === s).length;
  return {
    ...analise,
    resumo: { total: analise.linhas.length, novos: conta("novo"), atualizar: conta("atualizar"), existentes: conta("existente"), erros: conta("erro") },
  };
}
