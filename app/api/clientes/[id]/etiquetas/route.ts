import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { registrarAlteracaoClienteFora } from "@/lib/clientes/alteracoes-server";
import { lerEtiquetas } from "@/lib/clientes/etiquetas";
import { etiquetasEmUso } from "@/lib/clientes/etiquetas-server";

type Params = { params: Promise<{ id: string }> };

/**
 * Grava as etiquetas do cliente (Geral › Adicionar etiquetas e o X de cada uma). Quem edita o cliente pode. A grafia de
 * uma etiqueta que a empresa já usa vale ("vip" vira "VIP" se "VIP" já existe), para o filtro da lista achar todos.
 */
export async function PUT(req: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Acesso não autorizado. Entre de novo." }, { status: 401 });
  if (!pode(session.user!.permissoes, "clientes", "editar", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const { id } = await params;
  const empresaId = session.user!.empresaId;
  const cliente = await prisma.cliente.findFirst({ where: { id, empresaId }, select: { id: true, etiquetas: true } });
  if (!cliente) return NextResponse.json({ erro: "Cliente não encontrado. Atualize a página." }, { status: 404 });

  const corpo = await req.json().catch(() => null);
  const lido = lerEtiquetas(corpo?.etiquetas);
  if (!lido.ok) return NextResponse.json({ erro: lido.erro }, { status: 400 });
  const grafia = new Map((await etiquetasEmUso(empresaId)).map((e) => [e.toLocaleLowerCase("pt-BR"), e]));
  const etiquetas = lido.etiquetas.map((e) => grafia.get(e.toLocaleLowerCase("pt-BR")) ?? e);

  await prisma.cliente.update({ where: { id }, data: { etiquetas } });
  await registrarAlteracaoClienteFora(id, "ATUALIZADO", { empresaId, usuarioId: session.user!.id, usuarioNome: session.user!.name }, cliente, { etiquetas });
  return NextResponse.json({ etiquetas });
}
