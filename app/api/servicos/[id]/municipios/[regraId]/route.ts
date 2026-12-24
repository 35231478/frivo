import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { validarRegraServico } from "@/lib/fiscal/iss-municipio";
import { regraComMunicipio } from "@/lib/fiscal/iss-municipio-server";

type Params = { params: Promise<{ id: string; regraId: string }> };

/** Impostos por cidade de prestação no serviço: editar (PUT) ou tirar (DELETE) uma cidade. Só da empresa da sessão. */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id, regraId } = await params;
  const atual = await prisma.servicoMunicipio.findFirst({ where: { id: regraId, servicoId: id, empresaId }, select: { id: true } });
  if (!atual) return NextResponse.json({ erro: "Cidade não encontrada. Atualize a página." }, { status: 404 });
  const validada = validarRegraServico(await req.json().catch(() => ({})));
  if (!validada.ok) return NextResponse.json({ erro: validada.erro }, { status: 400 });
  const v = await regraComMunicipio(validada.dados);
  if (!v.ok) return NextResponse.json({ erro: v.erro }, { status: 400 });
  const outra = await prisma.servicoMunicipio.findFirst({ where: { servicoId: id, chave: v.dados.chave, id: { not: regraId } }, select: { id: true } });
  if (outra) return NextResponse.json({ erro: `${v.dados.cidade}/${v.dados.uf} já está neste serviço.` }, { status: 409 });
  await prisma.servicoMunicipio.update({ where: { id: regraId }, data: v.dados });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  const { id, regraId } = await params;
  // Tirar a cidade só volta à regra de baixo (a cidade em ISS por município ou o cadastro); nota e fatura feitas não mudam
  const r = await prisma.servicoMunicipio.deleteMany({ where: { id: regraId, servicoId: id, empresaId: guard.session.user!.empresaId } });
  if (!r.count) return NextResponse.json({ erro: "Cidade não encontrada. Atualize a página." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
