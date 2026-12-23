import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { pode } from "@/lib/permissoes";
import { hrefFornecedorAvulso, podePerfilFornecedor } from "@/lib/clientes/perfis";
import { dadosFornecedorAvulso } from "@/lib/clientes/fornecedor-avulso-server";

/** Edita o cadastro só de fornecedor (sem cliente ligado). Outra empresa ou já ligado a um cliente: 404. */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const u = session.user;
  if (!podePerfilFornecedor((m, a) => pode(u.permissoes, m, a, u.role)))
    return NextResponse.json({ erro: "Sem permissão para editar fornecedor (Financeiro › Fluxo de caixa ou Configurações)." }, { status: 403 });
  const { id } = await params;
  const atual = await prisma.fornecedor.findFirst({ where: { id, empresaId: u.empresaId, clienteId: null }, select: { id: true } });
  if (!atual) return NextResponse.json({ erro: "Cadastro não encontrado. Atualize a página." }, { status: 404 });
  const r = await dadosFornecedorAvulso(u.empresaId, await req.json().catch(() => null), id);
  if ("resposta" in r) return r.resposta;
  await prisma.fornecedor.update({ where: { id }, data: r.dados });
  return NextResponse.json({ id, href: hrefFornecedorAvulso(id) });
}
