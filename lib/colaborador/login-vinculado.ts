/**
 * O LOGIN DO APP ligado ao colaborador — quem muda junto quando o e-mail da ficha (ou da planilha) muda.
 *
 * O vínculo colaborador ↔ login é pelo e-mail (sem coluna própria; lib/tecnico/escopo, acesso ao app). Até aqui a ficha
 * e a importação pegavam QUALQUER usuário da empresa com o e-mail antigo e o renomeavam. Um colaborador cadastrado com o
 * e-mail do dono (SUPER_ADMIN) levou a troca para o login do dono, que ficou sem entrar.
 *
 * A regra agora (uma só, usada na ficha e na importação):
 *  - Só o login do APP DO TÉCNICO muda junto: papel TECNICO, o único que a tela "Acesso ao app" cria e liga ao
 *    colaborador. Login de painel (SUPER_ADMIN, ADMIN, GERENTE, OPERADOR) NUNCA muda pela ficha: é gerido em
 *    Configurações › Usuários e em Meu perfil. A ficha muda só o e-mail do colaborador e avisa.
 *  - O e-mail antigo de OUTRO colaborador também (de qualquer situação): o vínculo é ambíguo, o login não muda, e avisa.
 *  - O e-mail novo já usado por outro colaborador: grava, e avisa (dois colaboradores com o mesmo e-mail deixam o
 *    vínculo com o login ambíguo).
 */
import type { Prisma, PrismaClient } from "@prisma/client";
import { normalizarEmailLogin } from "@/lib/acesso/email-unico";

/** O único papel de login que muda junto com o e-mail do colaborador (o do app do técnico). */
export const PAPEL_LOGIN_DO_APP = "TECNICO" as const;

type Db = Pick<PrismaClient, "usuario" | "tecnico"> | Pick<Prisma.TransactionClient, "usuario" | "tecnico">;

export const avisoOutrosColaboradores = (nomes: string[]) =>
  `${nomes.length === 1 ? "Outro colaborador usa" : "Outros colaboradores usam"} este e-mail: ${nomes.join(", ")}. Use um e-mail por colaborador.`;
export const avisoLoginDoPainel = (nome: string) =>
  `O e-mail antigo é login de ${nome}, usuário do painel. Esse login não mudou: troque em Configurações › Usuários, se for o caso.`;
export const avisoLoginAmbiguo = (nomes: string[]) =>
  `O e-mail antigo também está em ${nomes.join(", ")}. O login do app não mudou: acerte o e-mail dos colaboradores e troque o login em Configurações › Usuários.`;

const porEmail = (email: string) => ({ equals: email, mode: "insensitive" as const });

/** Outros colaboradores da empresa (qualquer situação) com este e-mail. */
export async function outrosColaboradoresComEmail(db: Db, empresaId: string, email: string | null | undefined, exceto?: string | null) {
  const e = normalizarEmailLogin(email);
  if (!e) return [];
  return (db.tecnico as PrismaClient["tecnico"]).findMany({
    where: { empresaId, email: porEmail(e), ...(exceto ? { id: { not: exceto } } : {}) },
    orderBy: { nome: "asc" },
    select: { id: true, nome: true },
  });
}

/**
 * O login do app REALMENTE ligado ao colaborador pelo e-mail de hoje: papel TECNICO, na empresa, e nenhum outro
 * colaborador com o mesmo e-mail. Devolve também por que um login com esse e-mail NÃO é o dele (vira aviso).
 */
export async function loginDoAppDoColaborador(db: Db, empresaId: string, tecnicoId: string, emailAtual: string | null | undefined) {
  const e = normalizarEmailLogin(emailAtual);
  if (!e) return { login: null, motivo: null as string | null };
  const usuario = await (db.usuario as PrismaClient["usuario"]).findFirst({
    where: { empresaId, email: porEmail(e) },
    select: { id: true, nome: true, role: true },
  });
  if (!usuario) return { login: null, motivo: null };
  if (usuario.role !== PAPEL_LOGIN_DO_APP) return { login: null, motivo: avisoLoginDoPainel(usuario.nome) };
  const outros = await outrosColaboradoresComEmail(db, empresaId, e, tecnicoId);
  if (outros.length) return { login: null, motivo: avisoLoginAmbiguo(outros.map((o) => o.nome)) };
  return { login: { id: usuario.id }, motivo: null };
}

/**
 * A troca de e-mail do colaborador: qual login muda junto (ou nenhum) e os avisos para a pessoa.
 * Não grava nada: quem chama confere a unicidade do e-mail novo (lib/acesso/email-unico) e grava.
 */
export async function trocaDeEmailDoColaborador(
  db: Db,
  p: { empresaId: string; tecnicoId: string; emailAntigo: string | null | undefined; emailNovo: string | null | undefined },
) {
  const antigo = normalizarEmailLogin(p.emailAntigo);
  const novo = normalizarEmailLogin(p.emailNovo);
  const avisos: string[] = [];
  if (novo && novo !== antigo) {
    const outros = await outrosColaboradoresComEmail(db, p.empresaId, novo, p.tecnicoId);
    if (outros.length) avisos.push(avisoOutrosColaboradores(outros.map((o) => o.nome)));
  }
  if (!antigo || novo === antigo) return { login: null, avisos };
  const { login, motivo } = await loginDoAppDoColaborador(db, p.empresaId, p.tecnicoId, antigo);
  if (motivo) avisos.push(motivo);
  return { login, avisos };
}
