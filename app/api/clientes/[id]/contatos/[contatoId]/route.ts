import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { contatoClienteSchema, contatoContextoSchema, dadosParciais } from "@/lib/validations";
import { contatoSeguro } from "@/lib/contato-cliente";
import { emailDePortalEmUso, MSG_EMAIL_PORTAL_EM_USO } from "@/lib/acesso/email-unico";
import { erroNoCampo } from "@/lib/forms/erros-server";
import { contatoRepetido, mensagemContatoRepetido, type DadosContato } from "@/lib/clientes/contato-repetido";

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

  const parsed = contatoClienteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  }

  const erroPortal = await emailDoPortalRecusado(existente, parsed.data.email);
  if (erroPortal) return erroPortal;
  const repetido = await repeteOutro(id, empresaId, contatoId, parsed.data);
  if (repetido) return repetido;

  const atualizado = await prisma.contatoCliente.update({
    where: { id: contatoId },
    data: parsed.data,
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

  const existente = await prisma.contatoCliente.findFirst({ where: { id: contatoId, clienteId: id, empresaId }, select: { id: true, nome: true, email: true, telefone: true, whatsapp: true, senha: true } });
  if (!existente) return NextResponse.json({ erro: "Contato não encontrado. Atualize a página." }, { status: 404 });

  const body = await req.json().catch(() => null);
  // Reativar (botão padrão dos cadastros): { ativo: true } — o contato volta às listas e seletores
  if (body?.ativo === true) {
    const reativado = await prisma.contatoCliente.update({ where: { id: contatoId }, data: { ativo: true } });
    return NextResponse.json(contatoSeguro(reativado));
  }
  const parsed = contatoContextoSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const dados = dadosParciais(parsed.data);
  if (!Object.keys(dados).length) return NextResponse.json({ erro: "Nada para alterar." }, { status: 400 });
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
  return NextResponse.json({ ok: true });
}
