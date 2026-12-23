import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao, erroNoCampo } from "@/lib/forms/erros-server";
import { contatoRepetido, mensagemContatoRepetido } from "@/lib/clientes/contato-repetido";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { contatoClienteSchema } from "@/lib/validations";
import { contatoSeguro } from "@/lib/contato-cliente";

type Params = { params: Promise<{ id: string }> };

export async function GET(_: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Acesso não autorizado. Entre de novo." }, { status: 401 });
  if (!pode(session.user!.permissoes, "clientes", "visualizar", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const { id } = await params;
  const empresaId = session.user!.empresaId;

  const contatos = await prisma.contatoCliente.findMany({
    where: { clienteId: id, empresaId, ativo: true },
    orderBy: [{ principal: "desc" }, { nome: "asc" }],
    // Acessos por local (#607, PR 3): os locais do Usuário de local, para a aba Portal
    include: { locaisPortal: { select: { unidadeId: true, padrao: true }, orderBy: { criadoEm: "asc" } } },
  });

  return NextResponse.json(contatos.map(contatoSeguro));
}

export async function POST(req: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Acesso não autorizado. Entre de novo." }, { status: 401 });
  if (!pode(session.user!.permissoes, "clientes", "editar", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const { id } = await params;
  const empresaId = session.user!.empresaId;

  const cliente = await prisma.cliente.findFirst({ where: { id, empresaId } });
  if (!cliente) return NextResponse.json({ erro: "Cliente não encontrado. Atualize a página." }, { status: 404 });

  const body = await req.json();
  const parsed = contatoClienteSchema.safeParse(body);
  if (!parsed.success) {
    return erroDeValidacao(parsed.error);
  }

  // QA-27: o mesmo contato (nome e e-mail, ou nome e telefone) não entra duas vezes no mesmo cliente
  const existentes = await prisma.contatoCliente.findMany({ where: { clienteId: id, empresaId }, select: { id: true, nome: true, email: true, telefone: true, whatsapp: true, ativo: true } });
  const repetido = contatoRepetido(parsed.data, existentes);
  if (repetido) return erroNoCampo(repetido.campo === "e-mail" ? "email" : "telefone", mensagemContatoRepetido(repetido), 409);

  const contato = await prisma.contatoCliente.create({
    data: { ...parsed.data, empresaId, clienteId: id },
  });

  return NextResponse.json(contatoSeguro(contato), { status: 201 });
}
