import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { exigirModuloNaApi } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";

type Params = { params: Promise<{ id: string }> };

/**
 * Acessos por local (#607, item f; PC2-17): "Aprovar orçamento do local", na aba Portal da ficha do cliente.
 * GET = ligado ou não. PATCH { ligado } = trocar. Desligado (o padrão): só o Administrador aprova pelo portal.
 */
export async function GET(_: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (!pode(session.user!.permissoes, "clientes", "visualizar", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const { id } = await params;
  const c = await prisma.cliente.findFirst({ where: { id, empresaId: session.user!.empresaId }, select: { portalLocalAprovaOrcamento: true } });
  if (!c) return NextResponse.json({ erro: "Cliente não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json({ ligado: c.portalLocalAprovaOrcamento });
}

const schema = z.object({ ligado: z.boolean({ invalid_type_error: "Informe ligado ou desligado.", required_error: "Informe ligado ou desligado." }) });

export async function PATCH(req: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (!pode(session.user!.permissoes, "clientes", "editar", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const { id } = await params;
  const empresaId = session.user!.empresaId;
  const semPortal = await exigirModuloNaApi(empresaId, "portal");
  if (semPortal) return semPortal;

  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  // Por empresa: um id de cliente de outra empresa não muda nada (404)
  const { count } = await prisma.cliente.updateMany({ where: { id, empresaId }, data: { portalLocalAprovaOrcamento: parsed.data.ligado } });
  if (!count) return NextResponse.json({ erro: "Cliente não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json({ ligado: parsed.data.ligado });
}
