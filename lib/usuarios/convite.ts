import { entraNoEncerramento } from "@/lib/encerramento/acesso-server";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { conferirConvite, ehTokenDeConvite, encerrarConvitesAbertos, usarConvite } from "@/lib/acesso/convite-acesso";
import { impressaoDaSenha, impressaoDoEmailDeLogin } from "@/lib/acesso/impressao-senha";
import { limparTentativas } from "@/lib/acesso/limite";
import { VALIDADE_CONVITE_HORAS } from "@/lib/acesso/convite-estado";

/**
 * Links para a pessoa DEFINIR a própria senha em /definir-senha — dois tipos, a mesma tela:
 *
 *  - CONVITE de acesso (Acesso ao app do colaborador, Configurações › Usuários): token aleatório guardado só como
 *    hash na tabela convites_acesso — com quem enviou, quando, validade, cancelar (lib/acesso/convite-acesso).
 *  - "Esqueci minha senha" (finalidade "recuperacao"): token ASSINADO (HMAC-SHA256 com o segredo do Auth), sem
 *    tabela, com id do usuário, validade e a "impressão" da senha atual (uso único: definiu a senha, o link morre).
 *    Vale VALIDADE_RECUPERACAO_MIN.
 *
 * Os convites assinados do modelo antigo (sem a marca de recuperação) que já estavam na caixa de alguém seguem
 * valendo até vencer (72 h); o Frivo não gera mais convites assim.
 */
export const VALIDADE_HORAS = VALIDADE_CONVITE_HORAS;
export const VALIDADE_RECUPERACAO_MIN = 60;
export { SENHA_MINIMA } from "@/lib/acesso/senha";

export type FinalidadeLink = "convite" | "recuperacao";

function segredo(): string {
  const s = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!s) throw new Error("Não foi possível gerar o convite. Fale com o suporte do Frivo.");
  return s;
}
const b64 = (b: Buffer | string) => Buffer.from(b).toString("base64url");
const assinar = (corpo: string) => createHmac("sha256", segredo()).update(corpo).digest("base64url");
const impressao = impressaoDaSenha;

/** Senha inicial impossível de adivinhar (o hash entra no banco; o texto não sai daqui). */
export async function senhaInicialAleatoria(): Promise<string> {
  return bcrypt.hash(randomBytes(32).toString("base64url"), 12);
}

export function gerarTokenSenha(u: { id: string; senha: string; email?: string }, finalidade: FinalidadeLink, agora = Date.now()): string {
  const validade = finalidade === "recuperacao" ? VALIDADE_RECUPERACAO_MIN * 60_000 : VALIDADE_HORAS * 3600_000;
  const dados = { u: u.id, e: agora + validade, f: impressao(u.senha), ...(u.email && { m: impressaoDoEmailDeLogin(u.email) }), ...(finalidade === "recuperacao" && { p: "r" }) };
  const corpo = b64(JSON.stringify(dados));
  return `${corpo}.${assinar(corpo)}`;
}

export type ErroConvite = "invalido" | "expirado" | "usado" | "substituido";
export const MENSAGEM_ERRO_CONVITE: Record<ErroConvite, string> = {
  invalido: "Link inválido. Peça um novo convite ao administrador.",
  expirado: "Este link expirou. Peça um novo convite ao administrador.",
  usado: "Este link já foi usado. Se esqueceu a senha, use “Esqueci minha senha” na tela de login.",
  substituido: "Este convite foi substituído por um mais novo. Use o link do convite mais recente ou peça outro ao administrador.",
};
export const MENSAGEM_ERRO_RECUPERACAO: Record<ErroConvite, string> = {
  invalido: "Link inválido. Peça um novo em “Esqueci minha senha”, na tela de login.",
  expirado: `Este link expirou (vale ${VALIDADE_RECUPERACAO_MIN} minutos). Peça um novo em “Esqueci minha senha”, na tela de login.`,
  usado: "Este link já foi usado. Se precisar, peça um novo em “Esqueci minha senha”, na tela de login.",
  substituido: "Este link foi substituído por um mais novo. Use o do e-mail mais recente.",
};
export const mensagemErroLink = (erro: ErroConvite, finalidade: FinalidadeLink) =>
  (finalidade === "recuperacao" ? MENSAGEM_ERRO_RECUPERACAO : MENSAGEM_ERRO_CONVITE)[erro];

/** Confere assinatura, validade, uso único e se o usuário segue ativo. */
type Verificacao =
  | { ok: true; finalidade: FinalidadeLink; usuario: { id: string; nome: string; email: string; empresaId: string } }
  | { ok: false; finalidade: FinalidadeLink; erro: ErroConvite };

export async function verificarTokenConvite(token: string, agora = Date.now()): Promise<Verificacao> {
  // Convite de acesso (token aleatório, conferido pelo hash na tabela)
  if (ehTokenDeConvite(String(token ?? ""))) {
    const c = await conferirConvite(token, agora);
    return c.ok ? { ok: true, finalidade: "convite", usuario: c.usuario } : { ok: false, finalidade: "convite", erro: c.erro };
  }
  const [corpo, assinatura] = String(token ?? "").split(".");
  let dados: { u?: string; e?: number; f?: string; m?: string; p?: string } = {};
  try { dados = JSON.parse(Buffer.from(corpo ?? "", "base64url").toString("utf8")); } catch { /* inválido abaixo */ }
  // Só escolhe o texto do erro; quem decide se o link vale é a assinatura.
  const finalidade: FinalidadeLink = dados?.p === "r" ? "recuperacao" : "convite";
  const erro = (e: ErroConvite) => ({ ok: false as const, finalidade, erro: e });
  if (!corpo || !assinatura) return erro("invalido");
  const esperado = Buffer.from(assinar(corpo));
  const recebido = Buffer.from(assinatura);
  if (esperado.length !== recebido.length || !timingSafeEqual(esperado, recebido)) return erro("invalido");
  if (!dados?.u || !dados.e || !dados.f) return erro("invalido");
  if (agora > dados.e) return erro("expirado");
  const u = await prisma.usuario.findUnique({ where: { id: dados.u }, select: { id: true, nome: true, email: true, empresaId: true, senha: true, ativo: true, role: true, empresa: { select: { ativo: true } } } });
  // Conta em encerramento: só o administrador ainda recupera a senha (lib/encerramento)
  if (!u || !u.ativo || (!u.empresa.ativo && !(finalidade === "recuperacao" && (await entraNoEncerramento({ role: u.role, empresaId: u.empresaId, empresaAtiva: false }, new Date(agora)))))) return erro("invalido");
  // O e-mail do login mudou depois do envio (sem a marca: o link gerado antes desta versão, que vence em minutos)
  if (dados.m !== undefined && dados.m !== impressaoDoEmailDeLogin(u.email)) return erro("invalido");
  if (impressao(u.senha) !== dados.f) return erro("usado");
  return { ok: true, finalidade, usuario: { id: u.id, nome: u.nome, email: u.email, empresaId: u.empresaId } };
}

/**
 * Define a senha pelo link (convite ou recuperação). Com isso o link deixa de valer, as sessões
 * abertas com a senha antiga caem (lib/sessao-ativa) e o bloqueio de login do e-mail é zerado.
 */
export async function definirSenhaPorConvite(token: string, senha: string): Promise<Verificacao> {
  if (ehTokenDeConvite(String(token ?? ""))) {
    const c = await usarConvite(token, senha);
    return c.ok ? { ok: true, finalidade: "convite", usuario: c.usuario } : { ok: false, finalidade: "convite", erro: c.erro };
  }
  const v = await verificarTokenConvite(token);
  if (!v.ok) return v;
  // A própria pessoa definiu a senha (convite ou "Esqueci minha senha"): nada a trocar depois
  await prisma.usuario.update({ where: { id: v.usuario.id }, data: { senha: await bcrypt.hash(senha, 12), trocarSenha: false } });
  await limparTentativas("LOGIN", { email: v.usuario.email });
  // Criou a senha por outro caminho: um convite que ainda estivesse valendo não serve mais
  await encerrarConvitesAbertos(v.usuario.id, "SENHA_DEFINIDA").catch((e) => console.error("[acesso] convites não encerrados", e));
  return v;
}
