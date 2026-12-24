import { juntarConfig, lerEnvio } from "@/lib/ao-mesmo-tempo/config";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { contatoClienteSchema, contatoContextoSchema, dadosParciais } from "@/lib/validations";
import { contatoSeguro } from "@/lib/contato-cliente";
import { emailDePortalEmUso, MSG_EMAIL_PORTAL_EM_USO } from "@/lib/acesso/email-unico";
import { erroNoCampo } from "@/lib/forms/erros-server";
import { contatoRepetido, mensagemContatoRepetido, type DadosContato } from "@/lib/clientes/contato-repetido";
import { cabeMaisUm } from "@/lib/portal/limite-acessos";
import { limiteDoCliente, outroAdministrador } from "@/lib/portal/limite-acessos-server";
import { registrarNoAcesso } from "@/lib/portal/historico-acesso-server";

/**
 * Caçada do portal P4-2: por que o contato com acesso ao portal volta SEM o acesso ao ser reativado. Inativo, ele não
 * ocupa vaga nem conta como Administrador; antes, reativar devolvia o acesso com a senha antiga mesmo com o limite cheio,
 * com outro Administrador já liberado ou com o e-mail dele já sendo o acesso de outro contato.
 */
async function motivoSemAcessoAoReativar(empresaId: string, clienteId: string, c: { id: string; email: string | null; senha: string | null; papelPortal: string | null }) {
  if (!c.senha) return null;
  if (c.email && await emailDePortalEmUso(c.email, c.id)) return "o e-mail dele já é o acesso de outro contato";
  const outro = c.papelPortal === "ADMINISTRADOR" ? await outroAdministrador(empresaId, clienteId, c.id) : null;
  if (outro) return `${outro.nome} é o Administrador deste cliente`;
  const s = await limiteDoCliente(empresaId, clienteId);
  if (s && !cabeMaisUm(s)) return "o limite de acessos do cliente está cheio";
  return null;
}
const avisoReativadoSemAcesso = (motivo: string) =>
  `Contato reativado sem o acesso ao portal: ${motivo}. Libere o acesso de novo pela aba Portal, se precisar.`;

type Params = { params: Promise<{ id: string; contatoId: string }> };

/**
 * Contato COM acesso ao portal: o e-mail é o login dele. Trocar por um que já é acesso de outro contato do
 * Frivo (qualquer empresa) é recusado — lib/acesso/email-unico. Sem acesso, o e-mail é só contato.
 */
async function emailDoPortalRecusado(c: { id: string; email: string | null; senha: string | null }, novo: string | null | undefined) {
  if (!c.senha || !novo || novo.trim().toLowerCase() === (c.email ?? "").trim().toLowerCase()) return null;
  return (await emailDePortalEmUso(novo, c.id)) ? NextResponse.json({ erro: MSG_EMAIL_PORTAL_EM_USO }, { status: 409 }) : null;
}

/** QA-27: a edição que deixaria este contato igual a outro do mesmo cliente (nome e e-mail, ou nome e telefone) */
async function repeteOutro(clienteId: string, empresaId: string, contatoId: string, dados: DadosContato) {
  const existentes = await prisma.contatoCliente.findMany({ where: { clienteId, empresaId }, select: { id: true, nome: true, email: true, telefone: true, whatsapp: true, ativo: true } });
  const r = contatoRepetido(dados, existentes, contatoId);
  return r ? erroNoCampo(r.campo === "e-mail" ? "email" : "telefone", mensagemContatoRepetido(r), 409) : null;
}

const ROTULOS = { nome: "Nome", cargo: "Cargo", matricula: "Matrícula", tipo: "Tipo", telefone: "Telefone", whatsapp: "WhatsApp", email: "E-mail" };

export async function PUT(req: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (!pode(session.user!.permissoes, "clientes", "editar", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const { id, contatoId } = await params;
  const empresaId = session.user!.empresaId;

  const existente = await prisma.contatoCliente.findFirst({
    where: { id: contatoId, clienteId: id, empresaId },
  });
  if (!existente) return NextResponse.json({ erro: "Contato não encontrado. Atualize a página." }, { status: 404 });

  const body = await req.json();

  // "Tornar principal" (como nos locais): o principal anterior deste cliente deixa de ser, na mesma transação
  if (body?._marcarPrincipal) {
    if (!existente.ativo) return NextResponse.json({ erro: "Reative o contato antes de torná-lo principal." }, { status: 409 });
    const [, atualizado] = await prisma.$transaction([
      prisma.contatoCliente.updateMany({ where: { clienteId: id, empresaId, principal: true }, data: { principal: false } }),
      prisma.contatoCliente.update({ where: { id: contatoId }, data: { principal: true } }),
    ]);
    return NextResponse.json(contatoSeguro(atualizado));
  }

  const envio = lerEnvio(body);
  const parsed = contatoClienteSchema.safeParse(envio.corpo);
  if (!parsed.success) {
    return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  }

  // 41ª volta: duas pessoas no mesmo contato: o que esta não mexeu fica como está gravado
  const { dados, mudou } = juntarConfig({ envio, lido: parsed.data, antesLido: contatoClienteSchema.safeParse(envio.antes).data, gravado: { ...existente, senha: undefined }, rotulos: ROTULOS });
  if (mudou) return NextResponse.json(mudou, { status: 409 });

  const erroPortal = await emailDoPortalRecusado(existente, dados.email);
  if (erroPortal) return erroPortal;
  const repetido = await repeteOutro(id, empresaId, contatoId, dados);
  if (repetido) return repetido;

  const atualizado = await prisma.contatoCliente.update({
    where: { id: contatoId },
    data: dados,
  });

  return NextResponse.json(contatoSeguro(atualizado));
}

/**
 * PATCH: edição no contexto (de dentro da OS e do orçamento) — nome, cargo, telefone e e-mail, e só o que
 * mudou. Mesma permissão da edição completa; tipo, principal e o acesso ao portal não são tocados.
 * Com { ativo: true }: reativa o contato inativado (o botão padrão dos cadastros).
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (!pode(session.user!.permissoes, "clientes", "editar", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const { id, contatoId } = await params;
  const empresaId = session.user!.empresaId;

  const existente = await prisma.contatoCliente.findFirst({ where: { id: contatoId, clienteId: id, empresaId }, select: { id: true, nome: true, email: true, telefone: true, whatsapp: true, senha: true, papelPortal: true, ativo: true } });
  if (!existente) return NextResponse.json({ erro: "Contato não encontrado. Atualize a página." }, { status: 404 });

  const body = await req.json().catch(() => null);
  // Reativar (botão padrão dos cadastros): { ativo: true } — o contato volta às listas e seletores
  if (body?.ativo === true) {
    const motivo = existente.ativo ? null : await motivoSemAcessoAoReativar(empresaId, id, existente);
    const reativado = await prisma.contatoCliente.update({
      where: { id: contatoId },
      // Sem caber, o acesso sai como no "Revogar" (a senha e a troca pendente); o contato volta às listas
      data: motivo ? { ativo: true, senha: null, senhaProvisoria: null, trocarSenha: false, acessoBloqueadoEm: null } : { ativo: true },
    });
    // O contato volta com o acesso que tinha; sem vaga, o acesso já estava fora desde a inativação
    if (!existente.ativo && existente.senha && !motivo) await registrarNoAcesso({ empresaId, clienteId: id, contato: existente }, { usuarioId: session.user!.id, nome: session.user!.name }, [{ acao: "REATIVOU", detalhe: "Contato reativado" }]);
    return NextResponse.json({ ...contatoSeguro(reativado), ...(motivo ? { aviso: avisoReativadoSemAcesso(motivo) } : {}) });
  }
  const parsed = contatoContextoSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const dados = dadosParciais(parsed.data);
  if (!Object.keys(dados).length) return NextResponse.json({ erro: "Nenhuma alteração informada. Altere um campo e salve de novo." }, { status: 400 });
  const erroPortal = await emailDoPortalRecusado(existente, (dados as { email?: string | null }).email);
  if (erroPortal) return erroPortal;
  // QA-27: só o que mudou vem no corpo; a comparação é com o contato inteiro depois da mudança
  const { nome, email, telefone, whatsapp } = existente;
  const repetido = await repeteOutro(id, empresaId, contatoId, { nome, email, telefone, whatsapp, ...(dados as DadosContato) });
  if (repetido) return repetido;
  const atualizado = await prisma.contatoCliente.update({ where: { id: contatoId }, data: dados });
  return NextResponse.json(contatoSeguro(atualizado));
}

export async function DELETE(_: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (!pode(session.user!.permissoes, "clientes", "editar", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const { id, contatoId } = await params;
  const empresaId = session.user!.empresaId;

  const existente = await prisma.contatoCliente.findFirst({
    where: { id: contatoId, clienteId: id, empresaId },
  });
  if (!existente) return NextResponse.json({ erro: "Contato não encontrado. Atualize a página." }, { status: 404 });

  await prisma.contatoCliente.update({ where: { id: contatoId }, data: { ativo: false } });
  if (existente.ativo && existente.senha) await registrarNoAcesso({ empresaId, clienteId: id, contato: existente }, { usuarioId: session.user!.id, nome: session.user!.name }, [{ acao: "INATIVOU", detalhe: "Contato inativado" }]);
  return NextResponse.json({ ok: true });
}
