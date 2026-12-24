import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { historicoDoAcesso } from "@/lib/portal/historico-acesso-server";

/** O histórico do acesso ao portal do cliente (#607, item e): só leitura, da ação mais nova para a mais antiga */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("clientes", "visualizar");
  if (guard.erro) return guard.resposta;
  const { empresaId } = guard.session.user!;
  const { id } = await params;
  const cliente = await prisma.cliente.findFirst({ where: { id, empresaId }, select: { id: true } });
  if (!cliente) return NextResponse.json({ erro: "Cliente não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json(await historicoDoAcesso(empresaId, id, req.nextUrl.searchParams.get("antes")));
}
