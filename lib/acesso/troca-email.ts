import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { enviarEmail } from "@/lib/email";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { permissoesDoUsuario, permissoesExcedentes, type Permissoes } from "@/lib/permissoes";
import { MSG_EMAIL_LOGIN_EM_USO, emailDeLoginEmUso, normalizarEmailLogin } from "@/lib/acesso/email-unico";
import { conferirBloqueio, registrarTentativa } from "@/lib/acesso/limite";
import { VALIDADE_CONVITE_HORAS } from "@/lib/acesso/convite-estado";
import { aguardaSenha, criarConvite, ehTokenDeConvite, encerrarConvitesAbertos, hashDoToken, novoTokenConvite, type ResultadoConvite } from "@/lib/acesso/convite-acesso";

/**
 * TROCAR O E-MAIL DE LOGIN de um usuário do escritório (Configurações › Usuários). Tabela trocas_email_login
 * (prisma/sql/2027-07-20_troca_email_login.sql).
 *
 * O e-mail de login é por onde chega o "Esqueci minha senha": quem o troca pode virar a pessoa. Por isso:
 *  - as travas da tela de Usuários: ninguém troca o próprio por aqui (Meu perfil pede a senha), nem o de quem tem mais
 *    acesso; o login do app segue a ficha do colaborador, que leva o login junto;
 *  - único no Frivo inteiro, conferido no pedido e de novo na confirmação;
 *  - só vale depois que a pessoa abre o link mandado ao NOVO e-mail (72 h, uso único). Até lá o login é o atual. O link
 *    nunca volta para quem pediu: provaria só que ele o copiou;
 *  - pedido, cancelamento e confirmação ficam em Configurações › Histórico.
 *
 * Quem ainda não criou a senha não tem o que confirmar: o e-mail muda na hora, o convite anterior para de valer e um
 * convite novo vai ao e-mail certo. Só entra quem abrir esse convite.
 */
export const VALIDADE_TROCA_EMAIL_HORAS = VALIDADE_CONVITE_HORAS;
export const linkDaTroca = (baseUrl: string, token: string) => `${baseUrl.replace(/\/$/, "")}/confirmar-email?token=${encodeURIComponent(token)}`;

export const MSG_EMAIL_PROPRIO = "Para trocar o próprio e-mail, use Meu perfil.";
export const MSG_EMAIL_DO_SUPER_ADMIN = "O e-mail deste usuário é trocado pela própria pessoa, em Meu perfil.";
export const MSG_EMAIL_NA_FICHA = "Login do app: troque o e-mail na ficha do colaborador.";
export const MSG_EMAIL_INATIVO = "Usuário inativo. Reative antes de trocar o e-mail.";
export const MSG_EMAIL_IGUAL = "Este já é o e-mail de login. Informe outro.";
const MSG_ALEM_DO_SEU = "Este usuário tem acessos além dos do usuário atual; só um administrador pode alterá-lo.";

export interface AtorTroca { id: string; empresaId: string; role: string; permissoes: Permissoes; baseUrl: string }
export interface TrocaPendente { email: string; expiraEm: string }
type Falha = { ok: false; status: number; erro: string; campo?: "email" };
export type ResultadoTroca = { ok: true; pendente: TrocaPendente } | { ok: true; email: string; convite: ResultadoConvite | null };

const SELECT_LOGIN = {
  id: true, nome: true, email: true, empresaId: true, ativo: true, role: true, ultimoAcesso: true,
  perfilAcesso: { select: { ativo: true, permissoes: true } },
} as const;
const igual = (email: string) => ({ equals: email, mode: "insensitive" as const });
const falha = (status: number, erro: string, campo?: "email"): Falha => ({ ok: false, status, erro, ...(campo && { campo }) });

/** O login, se este ator pode trocar o e-mail dele; senão, por que não */
async function loginQuePodeTrocar(ator: AtorTroca, usuarioId: string) {
  const u = await prisma.usuario.findFirst({ where: { id: usuarioId, empresaId: ator.empresaId }, select: SELECT_LOGIN });
  if (!u) return falha(404, "Usuário não encontrado. Atualize a página.");
  if (u.id === ator.id) return falha(400, MSG_EMAIL_PROPRIO, "email");
  if (u.role === "SUPER_ADMIN") return falha(403, MSG_EMAIL_DO_SUPER_ADMIN, "email");
  if (permissoesExcedentes(ator.permissoes, permissoesDoUsuario(u), ator.role).length > 0) return falha(403, MSG_ALEM_DO_SEU, "email");
  return { ok: true as const, u };
}

/** Os pedidos que ainda valem, por usuário (a lista de Usuários). O e-mail mudou por outro caminho: o pedido não vale mais. */
export async function trocasPendentes(empresaId: string, usuarios: { id: string; email: string }[], agora = new Date()): Promise<Map<string, TrocaPendente>> {
  if (!usuarios.length) return new Map();
  const abertas = await prisma.trocaEmailLogin.findMany({
    where: { empresaId, usuarioId: { in: usuarios.map((u) => u.id) }, encerradoEm: null, expiraEm: { gt: agora } },
    orderBy: { criadoEm: "asc" }, select: { usuarioId: true, emailAtual: true, emailNovo: true, expiraEm: true },
  });
  const atual = new Map(usuarios.map((u) => [u.id, u.email]));
  return new Map(abertas.filter((t) => atual.get(t.usuarioId) === t.emailAtual)
    .map((t) => [t.usuarioId, { email: t.emailNovo, expiraEm: t.expiraEm.toISOString() }]));
}

/**
 * A ficha do colaborador é ligada ao login pelo e-mail: a única ficha com o e-mail antigo acompanha o login, senão a
 * pessoa perderia as atividades dela. Já existindo ficha com o e-mail novo, nada muda (a ligação passa a ser com ela).
 */
async function levarFicha(tx: Prisma.TransactionClient, empresaId: string, antigo: string, novo: string): Promise<string[]> {
  if (await tx.tecnico.findFirst({ where: { empresaId, email: igual(novo) }, select: { id: true } })) return [];
  const fichas = await tx.tecnico.findMany({ where: { empresaId, email: igual(antigo) }, select: { id: true }, take: 2 });
  if (fichas.length !== 1) return [];
  await tx.tecnico.update({ where: { id: fichas[0].id }, data: { email: novo } });
  return [`E-mail na ficha do colaborador: ${antigo} → ${novo}`];
}

/** Pede a troca (ou reenvia o link, com o mesmo e-mail). O pedido novo só encerra o anterior depois que o e-mail saiu. */
export async function pedirTrocaDeEmail(ator: AtorTroca, usuarioId: string, emailNovo: string, agora = new Date()): Promise<ResultadoTroca | Falha> {
  const p = await loginQuePodeTrocar(ator, usuarioId);
  if (!p.ok) return p;
  const { u } = p;
  if (!u.ativo) return falha(409, MSG_EMAIL_INATIVO, "email");
  if (u.role === "TECNICO" && await prisma.tecnico.findFirst({ where: { empresaId: ator.empresaId, email: igual(u.email) }, select: { id: true } }))
    return falha(409, MSG_EMAIL_NA_FICHA, "email");
  const novo = normalizarEmailLogin(emailNovo)!;
  if (novo === normalizarEmailLogin(u.email)) return falha(400, MSG_EMAIL_IGUAL, "email");
  if (await emailDeLoginEmUso(novo, u.id)) return falha(409, MSG_EMAIL_LOGIN_EM_USO, "email");

  if (await aguardaSenha(u)) {
    await prisma.$transaction(async (tx) => {
      await encerrarConvitesAbertos(u.id, "SUBSTITUIDO", tx as typeof prisma);
      await tx.usuario.update({ where: { id: u.id }, data: { email: novo } });
      const daFicha = await levarFicha(tx, u.empresaId, u.email, novo);
      await registrarTrilha({ empresaId: u.empresaId, usuarioId: ator.id, grupo: "ACESSO", acao: "Trocou o e-mail de login de", nome: u.nome, mudancas: [`E-mail de login: ${u.email} → ${novo}`, ...daFicha] }, tx);
    });
    const c = await criarConvite({ usuario: { ...u, email: novo }, enviadoPorId: ator.id, baseUrl: ator.baseUrl, porEmail: true, agora });
    return { ok: true, email: novo, convite: c.ok ? { link: c.link, expiraEm: c.expiraEm, emailEnviado: c.emailEnviado, ...(c.erroEmail && { erroEmail: c.erroEmail }) } : null };
  }

  const bloqueio = await conferirBloqueio("CONVITE_ENVIO", { usuarioId: u.id }, agora);
  if (bloqueio.bloqueado) return falha(429, `Muitos e-mails para esta pessoa em pouco tempo. Tente de novo em ${bloqueio.minutos} min.`);
  await registrarTentativa("CONVITE_ENVIO", { usuarioId: u.id }, agora);
  const reenvio = (await trocasPendentes(ator.empresaId, [u], agora)).get(u.id)?.email === novo;
  const token = novoTokenConvite();
  const expiraEm = new Date(agora.getTime() + VALIDADE_TROCA_EMAIL_HORAS * 3600_000);
  const pedido = await prisma.trocaEmailLogin.create({
    data: { empresaId: u.empresaId, usuarioId: u.id, emailAtual: u.email, emailNovo: novo, tokenHash: hashDoToken(token), pedidoPorId: ator.id, criadoEm: agora, expiraEm },
    select: { id: true },
  });
  const r = await enviarEmail(u.empresaId, {
    tipo: "TROCA_EMAIL_LOGIN", para: novo,
    variaveis: { usuario_nome: u.nome, link_confirmar_email: linkDaTroca(ator.baseUrl, token), validade_link: `${VALIDADE_TROCA_EMAIL_HORAS} horas` },
    referenciaId: u.id, referenciaTipo: "USUARIO",
  }).catch((e: unknown) => ({ ok: false as const, erro: e instanceof Error ? e.message : undefined }));
  if (!r.ok) {
    await prisma.trocaEmailLogin.update({ where: { id: pedido.id }, data: { encerradoEm: agora, encerradoMotivo: "NAO_ENVIADO" } });
    return falha(409, `Confirmação não enviada: ${r.erro ?? "erro no envio."} O e-mail de login não mudou.`, "email");
  }
  await prisma.trocaEmailLogin.updateMany({ where: { usuarioId: u.id, encerradoEm: null, id: { not: pedido.id } }, data: { encerradoEm: agora, encerradoMotivo: "SUBSTITUIDO" } });
  await registrarTrilha({
    empresaId: u.empresaId, usuarioId: ator.id, grupo: "ACESSO", nome: u.nome,
    acao: reenvio ? "Reenviou a confirmação do novo e-mail de login de" : "Pediu a troca do e-mail de login de", mudancas: [`E-mail de login, a confirmar: ${u.email} → ${novo}`],
  });
  return { ok: true, pendente: { email: novo, expiraEm: expiraEm.toISOString() } };
}

/** Cancela o pedido: o link para de valer e o login continua com o e-mail atual */
export async function cancelarTrocaDeEmail(ator: AtorTroca, usuarioId: string, agora = new Date()): Promise<{ ok: true } | Falha> {
  const p = await loginQuePodeTrocar(ator, usuarioId);
  if (!p.ok) return p;
  const pendente = (await trocasPendentes(ator.empresaId, [p.u], agora)).get(usuarioId);
  const r = await prisma.trocaEmailLogin.updateMany({ where: { empresaId: ator.empresaId, usuarioId, encerradoEm: null }, data: { encerradoEm: agora, encerradoMotivo: "CANCELADO" } });
  if (!pendente || !r.count) return falha(409, "Nenhuma troca de e-mail a confirmar. Atualize a página.");
  await registrarTrilha({ empresaId: ator.empresaId, usuarioId: ator.id, grupo: "ACESSO", acao: "Cancelou a troca do e-mail de login de", nome: p.u.nome, mudancas: [`E-mail não confirmado: ${pendente.email}`] });
  return { ok: true };
}

/* ───────────────────────── O link público (/confirmar-email) ───────────────────────── */

export type ErroTroca = "invalido" | "expirado" | "usado" | "substituido" | "em-uso";
export const MENSAGEM_ERRO_TROCA: Record<ErroTroca, string> = {
  invalido: "Link inválido. Peça a troca de novo ao administrador.",
  expirado: `Este link expirou (vale ${VALIDADE_TROCA_EMAIL_HORAS} horas). Peça a troca de novo ao administrador.`,
  usado: "Este e-mail já foi confirmado. Entre com ele na tela de login.",
  substituido: "Este link foi substituído por um mais novo. Use o do e-mail mais recente.",
  "em-uso": MSG_EMAIL_LOGIN_EM_USO,
};
type Conferida = { ok: true; id: string; emailAtual: string; emailNovo: string; usuario: { id: string; nome: string; empresaId: string }; empresa: string } | { ok: false; erro: ErroTroca };

/** Confere o link: existe (pelo hash), vale, e o login é da mesma empresa, está ativo e continua com o e-mail do pedido. */
export async function conferirTrocaDeEmail(token: string, agora = new Date()): Promise<Conferida> {
  if (!ehTokenDeConvite(String(token ?? ""))) return { ok: false, erro: "invalido" };
  // sem-empresa: link público; a empresa vem do próprio pedido e é conferida contra a do login
  const t = await prisma.trocaEmailLogin.findUnique({
    where: { tokenHash: hashDoToken(token) },
    select: {
      id: true, empresaId: true, emailAtual: true, emailNovo: true, expiraEm: true, encerradoEm: true, encerradoMotivo: true,
      usuario: { select: { id: true, nome: true, email: true, empresaId: true, ativo: true } }, empresa: { select: { nome: true, nomeFantasia: true, ativo: true } },
    },
  });
  if (!t) return { ok: false, erro: "invalido" };
  if (t.encerradoEm) return { ok: false, erro: t.encerradoMotivo === "CONFIRMADO" ? "usado" : t.encerradoMotivo === "SUBSTITUIDO" ? "substituido" : "invalido" };
  if (t.expiraEm <= agora) return { ok: false, erro: "expirado" };
  const u = t.usuario;
  if (u.empresaId !== t.empresaId || !u.ativo || !t.empresa.ativo || u.email !== t.emailAtual) return { ok: false, erro: "invalido" };
  if (await emailDeLoginEmUso(t.emailNovo, u.id)) return { ok: false, erro: "em-uso" };
  return { ok: true, id: t.id, emailAtual: t.emailAtual, emailNovo: t.emailNovo, usuario: { id: u.id, nome: u.nome, empresaId: u.empresaId }, empresa: t.empresa.nomeFantasia || t.empresa.nome };
}

/**
 * Confirma: o login passa ao novo e-mail. Uso único de verdade (o pedido é "tomado" com um UPDATE condicional), e o login
 * só muda se ainda tem o e-mail do pedido. A senha, a verificação em duas etapas e as sessões abertas continuam.
 */
export async function confirmarTrocaDeEmail(token: string, agora = new Date()): Promise<Conferida> {
  const v = await conferirTrocaDeEmail(token, agora);
  if (!v.ok) return v;
  const { usuario: u, emailAtual, emailNovo } = v;
  try {
    const erro = await prisma.$transaction(async (tx): Promise<ErroTroca | null> => {
      const tomou = await tx.trocaEmailLogin.updateMany({ where: { id: v.id, encerradoEm: null, expiraEm: { gt: agora } }, data: { encerradoEm: agora, encerradoMotivo: "CONFIRMADO" } });
      if (tomou.count !== 1) return "usado";
      if (await emailDeLoginEmUso(emailNovo, u.id, tx)) throw new EmUso();
      const mudou = await tx.usuario.updateMany({ where: { id: u.id, empresaId: u.empresaId, ativo: true, email: emailAtual }, data: { email: emailNovo } });
      if (mudou.count !== 1) throw new Mudou();
      const daFicha = await levarFicha(tx, u.empresaId, emailAtual, emailNovo);
      await registrarTrilha({ empresaId: u.empresaId, usuarioId: u.id, grupo: "ACESSO", acao: "Confirmou o novo e-mail de login de", nome: u.nome, mudancas: [`E-mail de login: ${emailAtual} → ${emailNovo}`, ...daFicha] }, tx);
      return null;
    });
    return erro ? { ok: false, erro } : v;
  } catch (e) {
    // Desfeito por inteiro: o e-mail foi usado por outro login, ou o deste mudou, entre a conferência e a gravação
    if (e instanceof EmUso || (e as { code?: string })?.code === "P2002") return { ok: false, erro: "em-uso" };
    if (e instanceof Mudou) return { ok: false, erro: "invalido" };
    throw e;
  }
}
class EmUso extends Error {}
class Mudou extends Error {}
