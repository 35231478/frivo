import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { enviarEmail } from "@/lib/email";
import { conferirBloqueio, limparTentativas, registrarTentativa } from "@/lib/acesso/limite";
import {
  VALIDADE_CONVITE_HORAS, aguardandoSenha, podeReceberLink, situacaoDoAcesso, type EstadoConvite, type MotivoEncerramento,
} from "@/lib/acesso/convite-estado";

/**
 * CONVITE DE ACESSO — o servidor (tabela convites_acesso, prisma/sql/2027-04-05_convites_acesso.sql).
 *
 * Um jeito só de dar acesso: o login nasce (ou já existe) com uma senha aleatória que ninguém conhece, e o Frivo manda
 * um LINK para a própria pessoa criar a senha em /definir-senha. O link:
 *  - leva um token aleatório de 256 bits; no banco fica SÓ o hash (sha256) — quem lê o banco não monta o link;
 *  - vale 72 h, é de USO ÚNICO e um convite novo encerra o anterior (um link valendo por vez);
 *  - morre se o convite for cancelado, se o login for bloqueado ou ganhar senha por outro caminho;
 *  - só serve ao login convidado, da empresa dele, com empresa e login ativos (multiempresa);
 *  - nunca carrega senha: o e-mail, o WhatsApp e as respostas da API levam só o link.
 */

export const hashDoToken = (token: string) => createHash("sha256").update(token).digest("base64url");
/** Token do convite: 32 bytes aleatórios (base64url, sem ponto — o ponto marca os links assinados antigos). */
export const novoTokenConvite = () => randomBytes(32).toString("base64url");
export const ehTokenDeConvite = (token: string) => /^[A-Za-z0-9_-]{40,60}$/.test(token);
export const linkDoConvite = (baseUrl: string, token: string) => `${baseUrl.replace(/\/$/, "")}/definir-senha?token=${encodeURIComponent(token)}`;

/** Quantos convites o mesmo login pode receber por hora (contra virar máquina de mandar e-mail) */
export const MAX_CONVITES_POR_HORA = 10;

/** Encerra os convites que ainda valem deste login (o motivo diz por quê). */
export async function encerrarConvitesAbertos(usuarioId: string, motivo: MotivoEncerramento, db: typeof prisma = prisma) {
  const agora = new Date();
  return db.conviteAcesso.updateMany({
    where: { usuarioId, encerradoEm: null },
    data: { encerradoEm: agora, encerradoMotivo: motivo },
  });
}

/** Login + convites → a situação que a tela mostra (com o nome de quem enviou). */
export async function estadoDoConvite(usuario: { id: string; ativo: boolean; ultimoAcesso: Date | null } | null): Promise<EstadoConvite> {
  if (!usuario) return situacaoDoAcesso(null, []);
  const convites = await prisma.conviteAcesso.findMany({
    where: { usuarioId: usuario.id },
    orderBy: { criadoEm: "desc" },
    take: 50,
    select: { criadoEm: true, expiraEm: true, encerradoEm: true, encerradoMotivo: true, emailEnviado: true, enviadoPorId: true },
  });
  const ids = [...new Set(convites.map((c) => c.enviadoPorId).filter((x): x is string => !!x))];
  const nomes = ids.length
    ? new Map((await prisma.usuario.findMany({ where: { id: { in: ids } }, select: { id: true, nome: true } })).map((u) => [u.id, u.nome]))
    : new Map<string, string>();
  return situacaoDoAcesso(usuario, convites.map((c) => ({ ...c, enviadoPorNome: c.enviadoPorId ? nomes.get(c.enviadoPorId) ?? null : null })));
}

export interface ResultadoConvite {
  /** O link (para copiar / WhatsApp). Só volta para quem convidou enquanto a pessoa nunca entrou — a rota confere. */
  link: string;
  expiraEm: string;
  emailEnviado: boolean;
  erroEmail?: string;
}

export type FalhaConvite = { ok: false; status: number; erro: string };

/**
 * Cria o convite (encerra o anterior) e, se pedido, manda o e-mail (modelo CONVITE_USUARIO, Configurações › E-mail).
 * Sem e-mail configurado o convite existe do mesmo jeito: quem convidou copia o link ou manda pelo WhatsApp.
 * Nada de link em log: se o e-mail falha, volta só o motivo.
 */
export async function criarConvite(p: {
  usuario: { id: string; nome: string; email: string; empresaId: string };
  enviadoPorId: string | null;
  baseUrl: string;
  porEmail: boolean;
  agora?: Date;
}): Promise<({ ok: true } & ResultadoConvite) | FalhaConvite> {
  const agora = p.agora ?? new Date();
  const bloqueio = await conferirBloqueio("CONVITE_ENVIO", { usuarioId: p.usuario.id }, agora);
  if (bloqueio.bloqueado) return { ok: false, status: 429, erro: `Muitos convites para esta pessoa em pouco tempo. Tente de novo em ${bloqueio.minutos} min.` };
  await registrarTentativa("CONVITE_ENVIO", { usuarioId: p.usuario.id }, agora);

  const token = novoTokenConvite();
  const expiraEm = new Date(agora.getTime() + VALIDADE_CONVITE_HORAS * 3600_000);
  const convite = await prisma.$transaction(async (tx) => {
    await encerrarConvitesAbertos(p.usuario.id, "SUBSTITUIDO", tx as typeof prisma);
    return tx.conviteAcesso.create({
      data: { empresaId: p.usuario.empresaId, usuarioId: p.usuario.id, tokenHash: hashDoToken(token), enviadoPorId: p.enviadoPorId, expiraEm, criadoEm: agora },
      select: { id: true },
    });
  });
  const link = linkDoConvite(p.baseUrl, token);
  let emailEnviado = false;
  let erroEmail: string | undefined;
  if (p.porEmail) {
    const r = await enviarEmail(p.usuario.empresaId, {
      tipo: "CONVITE_USUARIO", para: p.usuario.email,
      variaveis: { usuario_nome: p.usuario.nome, link_definir_senha: link, validade_convite: `${VALIDADE_CONVITE_HORAS} horas` },
      referenciaId: p.usuario.id, referenciaTipo: "USUARIO",
    }).catch((e: unknown) => ({ ok: false as const, erro: e instanceof Error ? e.message : "Não foi possível enviar. Tente de novo." }));
    emailEnviado = r.ok;
    if (r.ok) await prisma.conviteAcesso.update({ where: { id: convite.id }, data: { emailEnviado: true } });
    else erroEmail = "erro" in r && r.erro ? r.erro : "E-mail não enviado.";
  }
  return { ok: true, link, expiraEm: expiraEm.toISOString(), emailEnviado, ...(erroEmail && { erroEmail }) };
}

/* ───────────────────────── O link público (/definir-senha) ───────────────────────── */

export type ErroConviteAcesso = "invalido" | "expirado" | "usado" | "substituido";

type ConviteConferido =
  | { ok: true; conviteId: string; usuario: { id: string; nome: string; email: string; empresaId: string } }
  | { ok: false; erro: ErroConviteAcesso };

/** Confere o token: existe (pelo hash), vale, é da empresa do login, login e empresa ativos. */
export async function conferirConvite(token: string, agora = Date.now()): Promise<ConviteConferido> {
  if (!ehTokenDeConvite(token)) return { ok: false, erro: "invalido" };
  const c = await prisma.conviteAcesso.findUnique({
    where: { tokenHash: hashDoToken(token) },
    select: { id: true, empresaId: true, usuarioId: true, expiraEm: true, encerradoEm: true, encerradoMotivo: true },
  });
  if (!c) return { ok: false, erro: "invalido" };
  if (c.encerradoEm) {
    const m = c.encerradoMotivo;
    return { ok: false, erro: m === "USADO" || m === "SENHA_DEFINIDA" || m === "SENHA_MANUAL" ? "usado" : m === "SUBSTITUIDO" ? "substituido" : "invalido" };
  }
  if (c.expiraEm.getTime() <= agora) return { ok: false, erro: "expirado" };
  const u = await prisma.usuario.findFirst({
    where: { id: c.usuarioId, empresaId: c.empresaId },
    select: { id: true, nome: true, email: true, empresaId: true, ativo: true, empresa: { select: { ativo: true } } },
  });
  // Multiempresa: o convite só vale para o login da MESMA empresa em que foi criado
  if (!u || u.empresaId !== c.empresaId || !u.ativo || !u.empresa?.ativo) return { ok: false, erro: "invalido" };
  return { ok: true, conviteId: c.id, usuario: { id: u.id, nome: u.nome, email: u.email, empresaId: u.empresaId } };
}

/**
 * Usa o convite: grava a senha que a PESSOA escolheu (hash bcrypt) e encerra o convite. Uso único de verdade: o
 * convite é "tomado" com um UPDATE condicional (não encerrado, não vencido) — duas abas ao mesmo tempo, só uma passa.
 */
export async function usarConvite(token: string, senha: string, agora = new Date()): Promise<ConviteConferido> {
  const v = await conferirConvite(token, agora.getTime());
  if (!v.ok) return v;
  const hash = await bcrypt.hash(senha, 12);
  const tomou = await prisma.$transaction(async (tx) => {
    const r = await tx.conviteAcesso.updateMany({
      where: { id: v.conviteId, encerradoEm: null, expiraEm: { gt: agora } },
      data: { encerradoEm: agora, encerradoMotivo: "USADO" },
    });
    if (r.count !== 1) return false;
    await tx.usuario.update({ where: { id: v.usuario.id }, data: { senha: hash, trocarSenha: false } });
    return true;
  });
  if (!tomou) return { ok: false, erro: "usado" };
  await limparTentativas("LOGIN", { email: v.usuario.email });
  return v;
}

/* ───────────────────────── As ações de quem administra (as duas telas usam estas) ───────────────────────── */

export const SELECT_LOGIN_CONVITE = { id: true, nome: true, email: true, empresaId: true, ativo: true, role: true, ultimoAcesso: true } as const;
export interface LoginConvite { id: string; nome: string; email: string; empresaId: string; ativo: boolean; role: string; ultimoAcesso: Date | null }

export const MSG_JA_TEM_SENHA = "Esta pessoa já criou a senha dela: o link do convite não volta para quem convida. Se esqueceu a senha, ela usa “Esqueci minha senha” na tela de login.";

/** A pessoa ainda não criou a senha (o convite que a fez nascer não foi usado)? */
export async function aguardaSenha(login: LoginConvite): Promise<boolean> {
  if (login.ultimoAcesso) return false;
  const convites = await prisma.conviteAcesso.findMany({ where: { usuarioId: login.id }, select: { encerradoMotivo: true } });
  return aguardandoSenha(login, convites);
}

/**
 * Convidar (ou reenviar): só para quem nunca entrou nem criou a própria senha — senão quem convida receberia um link para trocar a senha de
 * outra pessoa e entrar no lugar dela. Reativa o login se o convite anterior tinha sido cancelado.
 * `podeReativar` é a trava da tela (ex.: Usuários: quem tem mais acesso que o convidante).
 */
export async function convidarLogin(login: LoginConvite, p: {
  enviadoPorId: string; baseUrl: string; porEmail: boolean; podeReativar?: () => Promise<string | null>;
}): Promise<({ ok: true } & ResultadoConvite) | FalhaConvite> {
  if (login.ultimoAcesso) return { ok: false, status: 409, erro: MSG_JA_TEM_SENHA };
  const convites = await prisma.conviteAcesso.findMany({ where: { usuarioId: login.id }, select: { encerradoMotivo: true } });
  if (!podeReceberLink(login, convites)) return { ok: false, status: 409, erro: MSG_JA_TEM_SENHA };
  if (!login.ativo) {
    const trava = await p.podeReativar?.();
    if (trava) return { ok: false, status: 409, erro: trava };
    await prisma.usuario.update({ where: { id: login.id }, data: { ativo: true } });
  }
  return criarConvite({ usuario: login, enviadoPorId: p.enviadoPorId, baseUrl: p.baseUrl, porEmail: p.porEmail });
}

/**
 * Cancelar o convite: o link para de valer. Se a pessoa ainda não tinha criado a senha, o login fica INATIVO (sem
 * acesso) — senão o "Esqueci minha senha" daria a ela o acesso que acabou de ser cancelado.
 */
export async function cancelarConviteLogin(login: LoginConvite, p: { podeInativar?: () => Promise<string | null> } = {}): Promise<{ ok: true } | FalhaConvite> {
  const inativar = login.ativo && await aguardaSenha(login);
  if (inativar) {
    const trava = await p.podeInativar?.();
    if (trava) return { ok: false, status: 409, erro: trava };
  }
  await encerrarConvitesAbertos(login.id, "CANCELADO");
  if (inativar) await prisma.usuario.update({ where: { id: login.id }, data: { ativo: false } });
  return { ok: true };
}
