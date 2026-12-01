import { NextRequest, NextResponse } from "next/server";
import { erroNoCampo } from "@/lib/forms/erros-server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { problemaSenha } from "@/lib/acesso/senha";
import { emailDeLoginEmUso, MSG_EMAIL_LOGIN_EM_USO } from "@/lib/acesso/email-unico";
import { PAPEL_LOGIN_DO_APP } from "@/lib/colaborador/login-vinculado";

/**
 * Acesso ao app do colaborador (Equipes › Colaboradores › Acesso ao app).
 *
 * Liberar o acesso cria/liga um usuário de LOGIN com papel TECNICO, da mesma empresa, ligado ao
 * colaborador pelo e-mail (a mesma convenção do resto do sistema — sem coluna nova). Esse usuário cai
 * no app "Meu dia" e tem o painel travado (lib/tecnico/modo.ts). Desligar o acesso inativa o login
 * (bloqueia a entrada sem apagar o colaborador). Gerenciar logins exige Configurações › gerenciar.
 *
 * LGPD: nada de senha em texto — só o hash (bcrypt) é gravado. A permissão é assada no login (JWT),
 * então ativar/desativar vale no PRÓXIMO login (a UI avisa).
 */

type Params = { params: Promise<{ id: string }> };

const MSG_LOGIN_DO_PAINEL = "Este e-mail é login de um usuário do painel, não do app: o acesso dele é gerido em Configurações › Usuários.";

const SELECT_USUARIO = { id: true, email: true, ativo: true, role: true } as const;

/** Usuário de login ligado ao colaborador — por e-mail, sem diferença de maiúsculas, na empresa. */
async function usuarioLigado(empresaId: string, email: string | null | undefined) {
  const e = (email ?? "").trim();
  if (!e) return null;
  return prisma.usuario.findFirst({
    where: { empresaId, email: { equals: e, mode: "insensitive" } },
    select: SELECT_USUARIO,
  });
}

function estado(email: string | null, usuario: { ativo: boolean; role: string } | null) {
  return { email: email || null, temLogin: !!usuario, acessoAtivo: !!usuario?.ativo, role: usuario?.role ?? null };
}

export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  const tecnico = await prisma.tecnico.findFirst({ where: { id, empresaId }, select: { email: true } });
  if (!tecnico) return NextResponse.json({ erro: "Não encontrado" }, { status: 404 });
  return NextResponse.json(estado(tecnico.email, await usuarioLigado(empresaId, tecnico.email)));
}

export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;

  const tecnico = await prisma.tecnico.findFirst({ where: { id, empresaId }, select: { id: true, nome: true, email: true } });
  if (!tecnico) return NextResponse.json({ erro: "Não encontrado" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const acessoAtivo = body?.acessoAtivo === true;
  const senha: string | undefined = typeof body?.senha === "string" && body.senha.length > 0 ? body.senha : undefined;
  const email = (tecnico.email ?? "").trim();
  const usuario = await usuarioLigado(empresaId, email);

  // Desligar o acesso: inativa o login DO APP (bloqueia a entrada), sem apagar nada. Login de painel com o mesmo
  // e-mail (dono, administrador…) não é o acesso ao app deste colaborador: nunca é inativado por aqui.
  if (!acessoAtivo) {
    if (usuario && usuario.role !== PAPEL_LOGIN_DO_APP) return erroNoCampo("email", MSG_LOGIN_DO_PAINEL, 409);
    if (usuario?.ativo) await prisma.usuario.update({ where: { id: usuario.id, role: PAPEL_LOGIN_DO_APP }, data: { ativo: false } });
    return NextResponse.json(estado(email, await usuarioLigado(empresaId, email)));
  }

  // Ligar o acesso precisa de e-mail (é a identidade de login).
  if (!email) {
    return erroNoCampo("email", "Defina o e-mail do colaborador (Dados pessoais) antes de liberar o acesso ao app.");
  }
  // E-mail único por empresa: outro colaborador ativo com o mesmo e-mail deixaria o vínculo ambíguo.
  const outro = await prisma.tecnico.findFirst({
    where: { empresaId, ativo: true, id: { not: tecnico.id }, email: { equals: email, mode: "insensitive" } },
    select: { id: true },
  });
  if (outro) return erroNoCampo("email", "Outro colaborador ativo já usa este e-mail. Use um e-mail único por colaborador.", 409);

  // O login procura o e-mail em TODAS as empresas: o deste acesso não pode ser login de outro usuário do
  // Frivo (o próprio login ligado, se já existe, não conflita consigo) — lib/acesso/email-unico
  if (await emailDeLoginEmUso(email, usuario?.id)) return erroNoCampo("email", MSG_EMAIL_LOGIN_EM_USO, 409);

  if (senha) {
    const prob = problemaSenha(senha);
    if (prob) return erroNoCampo("senha", prob);
  }

  if (usuario) {
    // Não sequestra uma conta de PAINEL com o mesmo e-mail: isso é login de gestão, não do app.
    if (usuario.role !== "TECNICO") {
      return erroNoCampo("email", "E-mail já usado por um usuário do painel: use outro para o acesso do técnico.", 409);
    }
    await prisma.usuario.update({
      where: { id: usuario.id },
      // Senha redefinida pelo gestor: o técnico troca no próximo login (só reativar não muda nada)
      data: { ativo: true, ...(senha ? { senha: await bcrypt.hash(senha, 12), trocarSenha: true } : {}) },
    });
    return NextResponse.json(estado(email, await usuarioLigado(empresaId, email)));
  }

  // Primeiro acesso: cria o login com senha inicial (obrigatória), papel TECNICO e o perfil de Técnico.
  if (!senha) return erroNoCampo("senha", "Defina uma senha inicial para liberar o acesso.");
  const perfil = await prisma.perfilAcesso.findFirst({
    where: { empresaId, tipo: "TECNICO" },
    orderBy: [{ padraoSistema: "desc" }, { criadoEm: "asc" }],
    select: { id: true },
  });
  if (!perfil) return NextResponse.json({ erro: "Nenhum perfil de Técnico encontrado. Crie um em Configurações › Perfis de acesso." }, { status: 400 });
  await prisma.usuario.create({
    // Senha inicial definida pelo gestor: o técnico troca no 1º login
    data: { empresaId, nome: tecnico.nome, email, role: "TECNICO", perfilAcessoId: perfil.id, ativo: true, senha: await bcrypt.hash(senha, 12), trocarSenha: true },
  });
  return NextResponse.json(estado(email, await usuarioLigado(empresaId, email)));
}
