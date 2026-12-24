import { NextRequest, NextResponse } from "next/server";
import { erroNoCampo } from "@/lib/forms/erros-server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { problemaSenha } from "@/lib/acesso/senha";
import { emailDeLoginEmUso, MSG_EMAIL_LOGIN_EM_USO } from "@/lib/acesso/email-unico";
import { PAPEL_LOGIN_DO_APP } from "@/lib/colaborador/login-vinculado";
import { senhaInicialAleatoria } from "@/lib/usuarios/convite";
import { urlBasePublica } from "@/lib/acesso/recuperacao";
import { conferirAcessoAoLoginExistente, perfilDaFichaParaLogin } from "@/lib/colaborador/perfil-do-login";
import { pode, type Permissoes } from "@/lib/permissoes";
import {
  SELECT_LOGIN_CONVITE, cancelarConviteLogin, convidarLogin, encerrarConvitesAbertos, estadoDoConvite, type LoginConvite,
} from "@/lib/acesso/convite-acesso";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";

/**
 * Acesso ao app do colaborador (Equipes › Colaboradores › Acesso ao app).
 *
 * O caminho padrão é o CONVITE (POST { acao: "convidar" | "cancelar" }): o Frivo cria o login sem senha conhecida e
 * manda um link de uso único (72 h) para o técnico criar a dele (lib/acesso/convite-acesso). O PUT segue para o que
 * fica em "Avançado" (senha definida pelo gestor) e para bloquear/desbloquear.
 *
 * Liberar o acesso cria/liga um usuário de LOGIN com papel TECNICO, da mesma empresa, ligado ao
 * colaborador pelo e-mail (a mesma convenção do resto do sistema — sem coluna nova), com o Perfil de acesso
 * escolhido na ficha (EQ-01; sem perfil na ficha, o de Técnico). Esse usuário cai
 * no app "Meu dia" e tem o painel travado (lib/tecnico/modo.ts). Desligar o acesso inativa o login
 * (bloqueia a entrada sem apagar o colaborador). Gerenciar logins exige Configurações › gerenciar.
 *
 * LGPD: nada de senha em texto — só o hash (bcrypt) é gravado. A permissão é assada no login (JWT),
 * então ativar/desativar vale no PRÓXIMO login (a UI avisa).
 */

type Params = { params: Promise<{ id: string }> };

const MSG_LOGIN_DO_PAINEL = "Este e-mail é login de um usuário do painel, não do app: o acesso dele é gerido em Configurações › Usuários.";

const SELECT_USUARIO = SELECT_LOGIN_CONVITE;

/** Usuário de login ligado ao colaborador — por e-mail, sem diferença de maiúsculas, na empresa. */
async function usuarioLigado(empresaId: string, email: string | null | undefined) {
  const e = (email ?? "").trim();
  if (!e) return null;
  return prisma.usuario.findFirst({
    where: { empresaId, email: { equals: e, mode: "insensitive" } },
    select: SELECT_USUARIO,
  });
}

/** O que a tela mostra: o login (se há) e a situação do convite (sem acesso, convite enviado, ativo, bloqueado…) */
async function estado(email: string | null, usuario: LoginConvite | null) {
  return { email: email || null, temLogin: !!usuario, acessoAtivo: !!usuario?.ativo, role: usuario?.role ?? null, ...(await estadoDoConvite(usuario)) };
}

const MSG_SEM_PERFIL = "Nenhum perfil de Técnico encontrado. Crie um em Configurações › Perfis de acesso.";

async function perfilTecnico(empresaId: string): Promise<string | null> {
  const perfil = await prisma.perfilAcesso.findFirst({
    where: { empresaId, tipo: "TECNICO" },
    orderBy: [{ padraoSistema: "desc" }, { criadoEm: "asc" }],
    select: { id: true },
  });
  return perfil?.id ?? null;
}

/** O perfil do login novo: o da ficha (EQ-01) ou, sem perfil na ficha, o de Técnico. A resposta de erro, se não der. */
async function perfilDoLoginNovo(empresaId: string, tecnicoId: string, ator: { id: string; role?: string; permissoes?: unknown }) {
  const r = await perfilDaFichaParaLogin(empresaId, tecnicoId, { id: ator.id, role: ator.role, permissoes: (ator.permissoes ?? {}) as Permissoes });
  if (!r.ok) return { resposta: erroNoCampo("perfilAcessoId", r.erro, r.status) };
  const perfilId = r.perfilId ?? await perfilTecnico(empresaId);
  if (!perfilId) return { resposta: NextResponse.json({ erro: MSG_SEM_PERFIL }, { status: 400 }) };
  return { perfilId };
}

/** O que impede LIGAR o acesso (convite ou senha manual) — a resposta de erro, ou null. */
async function recusaParaLigar(empresaId: string, tecnicoId: string, email: string, usuario: LoginConvite | null) {
  // Ligar o acesso precisa de e-mail (é a identidade de login).
  if (!email) {
    return erroNoCampo("email", "Defina o e-mail do colaborador (Dados pessoais) antes de liberar o acesso ao app.");
  }
  // E-mail único por empresa: outro colaborador ativo com o mesmo e-mail deixaria o vínculo ambíguo.
  const outro = await prisma.tecnico.findFirst({
    where: { empresaId, ativo: true, id: { not: tecnicoId }, email: { equals: email, mode: "insensitive" } },
    select: { id: true },
  });
  if (outro) return erroNoCampo("email", "Outro colaborador ativo já usa este e-mail. Use um e-mail único por colaborador.", 409);

  // O login procura o e-mail em TODAS as empresas: o deste acesso não pode ser login de outro usuário do
  // Frivo (o próprio login ligado, se já existe, não conflita consigo) — lib/acesso/email-unico
  if (await emailDeLoginEmUso(email, usuario?.id)) return erroNoCampo("email", MSG_EMAIL_LOGIN_EM_USO, 409);

  // Não sequestra uma conta de PAINEL com o mesmo e-mail: isso é login de gestão, não do app.
  if (usuario && usuario.role !== PAPEL_LOGIN_DO_APP) {
    return erroNoCampo("email", "E-mail já usado por um usuário do painel: use outro para o acesso do técnico.", 409);
  }
  return null;
}

export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  const tecnico = await prisma.tecnico.findFirst({ where: { id, empresaId }, select: { email: true } });
  if (!tecnico) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json(await estado(tecnico.email, await usuarioLigado(empresaId, tecnico.email)));
}

/** Quem mexeu no acesso ao app, na trilha da empresa (Financeiro › Histórico); a senha nunca entra */
const trilha = (u: { id: string; empresaId: string }, nome: string, acao: string, mudancas: string[] = []) =>
  registrarTrilha({ empresaId: u.empresaId, usuarioId: u.id, grupo: "ACESSO", acao, nome, mudancas });

export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;

  const tecnico = await prisma.tecnico.findFirst({ where: { id, empresaId }, select: { id: true, nome: true, email: true } });
  if (!tecnico) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const ator = { role: guard.session.user!.role, permissoes: guard.session.user!.permissoes as Permissoes };
  const acessoAtivo = body?.acessoAtivo === true;
  const senha: string | undefined = typeof body?.senha === "string" && body.senha.length > 0 ? body.senha : undefined;
  const email = (tecnico.email ?? "").trim();
  const usuario = await usuarioLigado(empresaId, email);

  // Desligar o acesso: inativa o login DO APP (bloqueia a entrada), sem apagar nada. Login de painel com o mesmo
  // e-mail (dono, administrador…) não é o acesso ao app deste colaborador: nunca é inativado por aqui.
  if (!acessoAtivo) {
    if (usuario && usuario.role !== PAPEL_LOGIN_DO_APP) return erroNoCampo("email", MSG_LOGIN_DO_PAINEL, 409);
    // Decisão de 22/12: login com mais acesso que o de quem pede não se bloqueia nem se reativa por aqui
    const trava = usuario && await conferirAcessoAoLoginExistente(empresaId, ator, usuario.id);
    if (trava) return NextResponse.json({ erro: trava }, { status: 403 });
    if (usuario?.ativo) await prisma.usuario.update({ where: { id: usuario.id, role: PAPEL_LOGIN_DO_APP }, data: { ativo: false } });
    // Bloqueado: um convite que ainda estivesse valendo não abre mais
    if (usuario) await encerrarConvitesAbertos(usuario.id, "BLOQUEADO");
    if (usuario?.ativo) await trilha(guard.session.user!, tecnico.nome, "Bloqueou o acesso ao app de", ["Situação: Ativo → Inativo"]);
    return NextResponse.json(await estado(email, await usuarioLigado(empresaId, email)));
  }

  const recusa = await recusaParaLigar(empresaId, tecnico.id, email, usuario);
  if (recusa) return recusa;

  if (senha) {
    const prob = problemaSenha(senha);
    if (prob) return erroNoCampo("senha", prob);
  }

  if (usuario) {
    // SEG-35: definir a senha de um login com acessos além dos seus é entrar com eles (a regra do SEG-02). Decisão de
    // 22/12: reativar, mesmo sem senha, segue a mesma regra
    const trava = await conferirAcessoAoLoginExistente(empresaId, ator, usuario.id);
    if (trava) return senha ? erroNoCampo("senha", trava, 403) : NextResponse.json({ erro: trava }, { status: 403 });
    await prisma.usuario.update({
      where: { id: usuario.id },
      // Senha redefinida pelo gestor: o técnico troca no próximo login (só reativar não muda nada)
      data: { ativo: true, ...(senha ? { senha: await bcrypt.hash(senha, 12), trocarSenha: true } : {}) },
    });
    // Senha definida à mão (Avançado): o convite que estivesse valendo perde o sentido
    if (senha) await encerrarConvitesAbertos(usuario.id, "SENHA_MANUAL");
    if (senha || !usuario.ativo) await trilha(guard.session.user!, tecnico.nome, usuario.ativo ? "Definiu nova senha do app para" : "Reativou o acesso ao app de",
      [usuario.ativo ? "" : "Situação: Inativo → Ativo", senha && !usuario.ativo ? "Nova senha definida" : ""]);
    return NextResponse.json(await estado(email, await usuarioLigado(empresaId, email)));
  }

  // Primeiro acesso: cria o login com senha inicial (obrigatória), papel TECNICO e o perfil da ficha (ou o de Técnico).
  if (!senha) return erroNoCampo("senha", "Defina uma senha inicial para liberar o acesso.");
  const novo = await perfilDoLoginNovo(empresaId, tecnico.id, guard.session.user!);
  if (novo.resposta) return novo.resposta;
  const perfilId = novo.perfilId;
  await prisma.usuario.create({
    // Senha inicial definida pelo gestor: o técnico troca no 1º login
    data: { empresaId, nome: tecnico.nome, email, role: "TECNICO", perfilAcessoId: perfilId, ativo: true, senha: await bcrypt.hash(senha, 12), trocarSenha: true },
  });
  await trilha(guard.session.user!, tecnico.nome, "Liberou o acesso ao app de", [`E-mail de login: ${email}`]);
  return NextResponse.json(await estado(email, await usuarioLigado(empresaId, email)));
}

/**
 * Convite (o caminho padrão): { acao: "convidar", canal: "email" | "link" } cria o login (se ainda não há) sem senha
 * conhecida e gera o link de uso único — "email" manda o e-mail; "link" só devolve o link (Copiar / WhatsApp).
 * { acao: "cancelar" } faz o link parar de valer (e, se o técnico ainda não criou a senha, o login fica sem acesso).
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("configuracoes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const eu = guard.session.user!;
  const empresaId = eu.empresaId;
  const { id } = await params;

  const tecnico = await prisma.tecnico.findFirst({ where: { id, empresaId }, select: { id: true, nome: true, email: true } });
  if (!tecnico) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const acao = body?.acao;
  const salvo = (tecnico.email ?? "").trim();
  // Ficha ainda sem e-mail: ele vem junto com o convite e é gravado nela (o que já existe só muda em Dados pessoais)
  const informado = !salvo && acao === "convidar" && body?.email != null && body.email !== "" ? z.string().trim().toLowerCase().email().safeParse(body.email) : null;
  if (informado && !informado.success) return erroNoCampo("email", "E-mail inválido. Confira e tente de novo.");
  if (informado && !pode(eu.permissoes as Permissoes, "equipes", "gerenciar", eu.role)) return erroNoCampo("email", "Preencher o e-mail da ficha requer a permissão Equipes › Gerenciar.", 403);
  const email = salvo || (informado?.success ? informado.data : "");
  let usuario = await usuarioLigado(empresaId, email);

  if (acao === "cancelar") {
    if (!usuario || usuario.role !== PAPEL_LOGIN_DO_APP) return NextResponse.json({ erro: "Não há convite para cancelar." }, { status: 409 });
    // Cancelar o convite deixa o login sem acesso: a mesma regra de bloquear
    const trava = await conferirAcessoAoLoginExistente(empresaId, { role: eu.role, permissoes: eu.permissoes as Permissoes }, usuario.id);
    if (trava) return NextResponse.json({ erro: trava }, { status: 403 });
    const r = await cancelarConviteLogin(usuario);
    if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
    await trilha(eu, tecnico.nome, "Cancelou o convite do app de");
    return NextResponse.json(await estado(email, await usuarioLigado(empresaId, email)));
  }
  if (acao !== "convidar") return NextResponse.json({ erro: "Ação inválida. Atualize a página e tente de novo." }, { status: 400 });

  const recusa = await recusaParaLigar(empresaId, tecnico.id, email, usuario);
  if (recusa) return recusa;
  if (usuario) {
    // SEG-35: o link do convite volta para quem gera; num login com acessos além dos seus, é entrar com eles
    const trava = await conferirAcessoAoLoginExistente(empresaId, { role: eu.role, permissoes: eu.permissoes as Permissoes }, usuario.id);
    if (trava) return NextResponse.json({ erro: trava }, { status: 403 });
  }
  // Só preenche o vazio: se outra pessoa gravou o e-mail agora, nada é trocado
  if (informado) {
    const { count } = await prisma.tecnico.updateMany({ where: { id: tecnico.id, empresaId, OR: [{ email: null }, { email: "" }] }, data: { email } });
    if (!count) return erroNoCampo("email", "A ficha já recebeu um e-mail. Atualize a página.", 409);
  }
  if (!usuario) {
    // Login novo SEM senha conhecida (aleatória, só o hash): quem cria a senha é o técnico, pelo link
    const novo = await perfilDoLoginNovo(empresaId, tecnico.id, eu);
    if (novo.resposta) return novo.resposta;
    const perfilId = novo.perfilId;
    usuario = await prisma.usuario.create({
      data: { empresaId, nome: tecnico.nome, email, role: PAPEL_LOGIN_DO_APP, perfilAcessoId: perfilId, ativo: true, senha: await senhaInicialAleatoria(), trocarSenha: false },
      select: SELECT_USUARIO,
    });
  }
  const r = await convidarLogin(usuario, { enviadoPorId: eu.id, baseUrl: urlBasePublica(req.nextUrl.origin), porEmail: body?.canal !== "link" });
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  const { ok: _ok, ...convite } = r;
  await trilha(eu, tecnico.nome, "Enviou o convite do app de", [`E-mail de login: ${email}`]);
  return NextResponse.json({ ...(await estado(email, await usuarioLigado(empresaId, email))), ...convite });
}
