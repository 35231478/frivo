import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { enviarEmail } from "@/lib/email";
import { temModulo } from "@/lib/modulos/servidor";
import { impressaoDaSenha } from "@/lib/acesso/impressao-senha";
import { recuperacaoNaoSaiu } from "@/lib/acesso/recuperacao";
import { limparTentativas } from "@/lib/acesso/limite";
import { registrarNoAcesso } from "@/lib/portal/historico-acesso-server";
import { VALIDADE_CONVITE_HORAS } from "@/lib/acesso/convite-estado";

/**
 * "Esqueci minha senha" do PORTAL DO CLIENTE (UX-5/Y13) — mesmo desenho do fluxo interno
 * (lib/usuarios/convite.ts), sem coluna nova no banco e sem senha em texto:
 *  - token assinado (HMAC-SHA256 com o segredo do Auth) com id do CONTATO, validade e a
 *    "impressão" da senha atual → expira, é de USO ÚNICO (definiu a senha, o link morre),
 *    não serve para contato sem acesso/inativo e não pode ser forjado;
 *  - a marca `p: "pc"` separa este token dos links de usuário interno: um NUNCA vale no
 *    lugar do outro.
 */
export const VALIDADE_RECUPERACAO_PORTAL_MIN = 60;
export const MENSAGEM_ESQUECI_PORTAL =
  "Se este e-mail tiver acesso ao portal, um link para criar uma nova senha chega na caixa de entrada em instantes.";

function segredo(): string {
  const s = process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!s) throw new Error("Não foi possível gerar o link de nova senha. Fale com o suporte do Frivo.");
  return s;
}
const b64 = (b: Buffer | string) => Buffer.from(b).toString("base64url");
const assinar = (corpo: string) => createHmac("sha256", segredo()).update(corpo).digest("base64url");

/**
 * CLI-07: o CONVITE do portal (a equipe libera o acesso e o sistema manda o link por e-mail) é o mesmo token, com a
 * validade do convite de usuário interno (lib/acesso/convite-estado) e a marca `c: 1`, para o aviso de expirado certo.
 */
export const VALIDADE_CONVITE_PORTAL_HORAS = VALIDADE_CONVITE_HORAS;

/**
 * SEG-28: a "impressão" do e-mail do contato (hash curto do e-mail como o login compara). Vai assinada no link: se a
 * empresa troca o e-mail do contato depois do envio, o link que foi para o e-mail antigo deixa de valer. Não permite
 * recuperar o e-mail.
 */
export const impressaoDoEmail = (email: string) =>
  createHash("sha256").update(`portal-email:${email.trim().toLowerCase()}`).digest("base64url").slice(0, 22);

export function gerarTokenSenhaPortal(c: { id: string; senha: string; email: string }, agora = Date.now(), convite = false): string {
  const validade = convite ? VALIDADE_CONVITE_PORTAL_HORAS * 3600_000 : VALIDADE_RECUPERACAO_PORTAL_MIN * 60_000;
  const dados = { u: c.id, e: agora + validade, f: impressaoDaSenha(c.senha), m: impressaoDoEmail(c.email), p: "pc", ...(convite ? { c: 1 } : {}) };
  const corpo = b64(JSON.stringify(dados));
  return `${corpo}.${assinar(corpo)}`;
}

export type ErroTokenPortal = "invalido" | "expirado" | "convite_expirado" | "convite_trocado" | "usado";
/** O link é de um convite ainda não aceito: a tela oferece "Pedir novo convite" */
export const aceitaNovoConvite = (e: ErroTokenPortal | undefined) => e === "convite_expirado" || e === "convite_trocado";
export const MENSAGEM_ERRO_TOKEN_PORTAL: Record<ErroTokenPortal, string> = {
  invalido: "Link inválido. Peça um novo em “Esqueci minha senha”, na tela de entrada do portal.",
  expirado: `Este link expirou (vale ${VALIDADE_RECUPERACAO_PORTAL_MIN} minutos). Peça um novo em “Esqueci minha senha”.`,
  convite_expirado: `Este convite expirou (vale ${VALIDADE_CONVITE_PORTAL_HORAS} horas).`,
  convite_trocado: "Este convite foi trocado por outro mais novo. Abra o último e-mail recebido.",
  usado: "Este link já foi usado. Se precisar, peça um novo em “Esqueci minha senha”.",
};

interface DadosDoToken { u: string; e: number; f: string; m?: string; c?: number }

/** O conteúdo do link, quando a assinatura é nossa e ele é do PORTAL (o prazo e o uso não são conferidos aqui) */
function lerTokenPortal(token: string): DadosDoToken | null {
  const [corpo, assinatura] = String(token ?? "").split(".");
  if (!corpo || !assinatura) return null;
  const esperado = Buffer.from(assinar(corpo));
  const recebido = Buffer.from(assinatura);
  if (esperado.length !== recebido.length || !timingSafeEqual(esperado, recebido)) return null;
  let dados: Partial<DadosDoToken> & { p?: string } = {};
  try { dados = JSON.parse(Buffer.from(corpo, "base64url").toString("utf8")); } catch { return null; }
  // Token de usuário interno (ou sem a marca do portal) NÃO entra aqui
  if (!dados?.u || !dados.e || !dados.f || dados.p !== "pc") return null;
  return dados as DadosDoToken;
}

/**
 * A empresa que mandou o link, também quando ele já venceu ou já foi usado: só para a tela mostrar a marca dela. A
 * assinatura é conferida; link adulterado não diz empresa nenhuma, e isto nunca dá acesso.
 */
export async function empresaDoLinkPortal(token: unknown): Promise<string | null> {
  const dados = typeof token === "string" && token ? lerTokenPortal(token) : null;
  if (!dados) return null;
  return (await prisma.contatoCliente.findUnique({ where: { id: dados.u }, select: { empresaId: true } }))?.empresaId ?? null;
}

/** Confere assinatura, validade, uso único, a marca do PORTAL e se o contato segue com acesso. */
export async function verificarTokenPortal(token: string, agora = Date.now()): Promise<
  | { ok: true; contato: { id: string; nome: string; email: string }; convite: boolean }
  | { ok: false; erro: ErroTokenPortal }
> {
  const erro = (e: ErroTokenPortal) => ({ ok: false as const, erro: e });
  const dados = lerTokenPortal(token);
  if (!dados) return erro("invalido");
  if (agora > dados.e && dados.c !== 1) return erro("expirado");
  const c = await prisma.contatoCliente.findFirst({
    // Bloqueado pela empresa (#607, item e): o link não serve (só a empresa desbloqueia). Caçada PC3-2: nem com a
    // empresa desativada (o envio do link já pedia; o link emitido antes da desativação ainda gravava a senha)
    where: { id: dados.u, ativo: true, senha: { not: null }, acessoBloqueadoEm: null, cliente: { ativo: true, portalAtivo: true, empresa: { ativo: true } } },
    select: { id: true, nome: true, email: true, senha: true, trocarSenha: true },
  });
  // Convite vencido: o prazo vem antes, para a tela dizer o motivo certo também a quem perdeu o acesso
  const vencido = agora > dados.e;
  if (!c?.email) return erro(vencido ? "convite_expirado" : "invalido");
  // SEG-28: o link é do e-mail para onde foi. Link emitido antes desta marca (sem `m`) vale até expirar, como antes
  if (dados.m !== undefined && dados.m !== impressaoDoEmail(c.email)) return erro("invalido");
  // Convite reenviado (ou senha provisória nova) antes de a pessoa criar a dela: este link morreu, mas não foi usado
  if (vencido) return erro("convite_expirado");
  if (impressaoDaSenha(c.senha!) !== dados.f) return erro(dados.c === 1 && c.trocarSenha ? "convite_trocado" : "usado");
  return { ok: true, contato: { id: c.id, nome: c.nome, email: c.email }, convite: dados.c === 1 };
}

/** O link já usado (assinatura e prazo conferidos por quem chama) gravou justamente esta senha? */
async function senhaJaDefinida(token: string, senha: string): Promise<boolean> {
  const { u } = JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")) as { u: string };
  const c = await prisma.contatoCliente.findUnique({ where: { id: u }, select: { senha: true } });
  return !!c?.senha && bcrypt.compare(senha, c.senha);
}

/** Define a senha pelo link: o link morre (impressão muda) e o bloqueio de login do portal zera. */
export async function definirSenhaPortal(token: string, senha: string) {
  const v = await verificarTokenPortal(token);
  // Internet ruim: a senha foi gravada e só a resposta se perdeu. O segundo toque, com a MESMA senha, confirma
  if (!v.ok) return v.erro === "usado" && (await senhaJaDefinida(token, senha)) ? { ok: true as const } : v;
  const antes = await prisma.contatoCliente.findUnique({ where: { id: v.contato.id }, select: { empresaId: true, clienteId: true, trocarSenha: true } });
  await prisma.contatoCliente.update({
    where: { id: v.contato.id },
    // A senha agora é do próprio contato: a troca obrigatória (se havia) está feita
    data: { senha: await bcrypt.hash(senha, 12), senhaProvisoria: null, trocarSenha: false },
  });
  await limparTentativas("PORTAL_LOGIN", { email: v.contato.email });
  // A primeira senha própria é o convite aceito (#607, item e); quem só esqueceu a senha não deixa linha
  if (antes?.trocarSenha) await registrarNoAcesso({ empresaId: antes.empresaId, clienteId: antes.clienteId, contato: v.contato }, { contatoId: v.contato.id, nome: v.contato.nome }, [{ acao: "CRIOU_SENHA" }]);
  return v;
}

/**
 * Manda o link para TODO contato com acesso ativo nesse e-mail (pode haver mais de uma empresa).
 * Quem decide se o e-mail existe é só o servidor — a resposta pública é sempre a mesma.
 */
export async function enviarRecuperacaoPortal(email: string, baseUrl: string): Promise<number> {
  const contatos = await prisma.contatoCliente.findMany({
    where: {
      email: { equals: email.trim(), mode: "insensitive" },
      ativo: true, senha: { not: null }, acessoBloqueadoEm: null,
      cliente: { ativo: true, portalAtivo: true, empresa: { ativo: true } },
    },
    select: { id: true, nome: true, email: true, senha: true, empresaId: true },
  });
  let enviados = 0;
  for (const c of contatos) {
    // Loja de Módulos: com o Portal desligado não há onde entrar — nada de link (a resposta pública segue a mesma)
    if (!(await temModulo(c.empresaId, "portal"))) continue;
    const link = `${baseUrl.replace(/\/$/, "")}/portal/definir-senha?token=${encodeURIComponent(gerarTokenSenhaPortal({ id: c.id, senha: c.senha!, email: c.email! }))}`;
    const r = await enviarEmail(c.empresaId, {
      // Modelo próprio do portal (o contato do cliente não usa "o sistema"), com a mesma unidade da tela: "1 hora"
      tipo: "PORTAL_RECUPERACAO_SENHA", para: c.email!,
      variaveis: { usuario_nome: c.nome, link_definir_senha: link, validade_link: VALIDADE_RECUPERACAO_PORTAL_MIN === 60 ? "1 hora" : `${VALIDADE_RECUPERACAO_PORTAL_MIN} minutos` },
      referenciaId: c.id, referenciaTipo: "CONTATO_CLIENTE",
    }).catch((e: unknown) => ({ ok: false, erro: e instanceof Error ? e.message : "Não foi possível enviar. Tente de novo." }));
    if (r.ok) enviados++;
    else {
      console.warn(`[portal] link de nova senha não enviado (contato ${c.id}): ${r.erro}`);
      await recuperacaoNaoSaiu(c.empresaId, c.nome, r.erro, "nova senha do portal do cliente");
    }
  }
  return enviados;
}

/**
 * CLI-07: convite do portal. A equipe libera o acesso do contato e o sistema manda, para o e-mail de login, o link de
 * criar a senha (vale VALIDADE_CONVITE_PORTAL_HORAS). Quem chama já conferiu permissão, módulo e o contato.
 */
export async function enviarConvitePortal(
  c: { id: string; nome: string; email: string; senha: string; empresaId: string },
  baseUrl: string,
): Promise<{ ok: boolean; erro?: string; link?: string }> {
  // O convite nunca derruba quem chama (liberar o acesso continua valendo): sem o segredo do link, só não envia
  let token: string;
  try { token = gerarTokenSenhaPortal({ id: c.id, senha: c.senha, email: c.email }, Date.now(), true); } catch (e) {
    console.warn(`[portal] convite não enviado (contato ${c.id}): ${e instanceof Error ? e.message : e}`);
    return { ok: false, erro: "Link do convite indisponível. Fale com o suporte do Frivo." };
  }
  const link = `${baseUrl.replace(/\/$/, "")}/portal/definir-senha?token=${encodeURIComponent(token)}`;
  const r = await enviarEmail(c.empresaId, {
    tipo: "PORTAL_CONVITE", para: c.email,
    variaveis: { usuario_nome: c.nome, link_definir_senha: link, validade_convite: `${VALIDADE_CONVITE_PORTAL_HORAS} horas` },
    referenciaId: c.id, referenciaTipo: "CONTATO_CLIENTE",
  }).catch((e: unknown) => ({ ok: false, erro: e instanceof Error ? e.message : "Não foi possível enviar. Tente de novo." }));
  // `link`: o mesmo do e-mail, para quem convidou mandar também pelo WhatsApp (Pessoas no portal, #607 item c)
  if (r.ok) return { ok: true, link };
  const erro = r.erro || "Não foi possível enviar. Tente de novo.";
  console.warn(`[portal] convite não enviado (contato ${c.id}): ${erro}`);
  return { ok: false, erro, link };
}

/**
 * "Pedir novo convite" (#607, item c), no link vencido ou trocado: quem abriu tem o link que o Frivo assinou, e o convite
 * novo vai para o e-mail do contato. Só para quem ainda não criou a senha e segue com o acesso liberado; inativado ou
 * bloqueado, a resposta manda falar com a empresa. `liberado`: o limite de pedidos (a mensagem, ou null para seguir).
 */
export async function pedirNovoConvite(token: string, baseUrl: string, liberado: (email: string) => Promise<string | null>): Promise<
  { ok: true; mensagem: string } | { ok: false; erro: string; status: 400 | 409 | 429 | 502 }
> {
  const dados = lerTokenPortal(token);
  if (!dados || dados.c !== 1) return { ok: false, erro: MENSAGEM_ERRO_TOKEN_PORTAL.invalido, status: 400 };
  const c = await prisma.contatoCliente.findFirst({
    where: { id: dados.u, ativo: true, senha: { not: null }, acessoBloqueadoEm: null, cliente: { ativo: true, portalAtivo: true, empresa: { ativo: true } } },
    select: { id: true, nome: true, email: true, senha: true, trocarSenha: true, empresaId: true },
  });
  // SEG-28: o link é do e-mail para onde foi. E-mail trocado na ficha: quem tem o link antigo não pede nada
  if (!c?.email || (dados.m !== undefined && dados.m !== impressaoDoEmail(c.email)) || !(await temModulo(c.empresaId, "portal"))) {
    return { ok: false, erro: "Este acesso não está liberado. Fale com quem enviou o convite.", status: 409 };
  }
  if (!c.trocarSenha) return { ok: false, erro: "A senha deste acesso já foi criada. Entre com ela ou use “Esqueci minha senha”.", status: 409 };
  const bloqueio = await liberado(c.email);
  if (bloqueio) return { ok: false, erro: bloqueio, status: 429 };
  const r = await enviarConvitePortal({ id: c.id, nome: c.nome, email: c.email, senha: c.senha!, empresaId: c.empresaId }, baseUrl);
  if (!r.ok) return { ok: false, erro: "Convite não enviado. Fale com quem enviou o convite.", status: 502 };
  return { ok: true, mensagem: `Novo convite enviado ao mesmo e-mail. O link vale ${VALIDADE_CONVITE_PORTAL_HORAS} horas.` };
}
