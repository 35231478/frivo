import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { validarRegraServico } from "@/lib/fiscal/iss-municipio";
import { listarRegrasDoServico, regraComMunicipio } from "@/lib/fiscal/iss-municipio-server";

/**
 * Impostos por cidade de prestação no serviço (Frente F, item 7). Financeiro › Fiscal (NFS-e), como ISS por município.
 * Só serviço da empresa da sessão (outro = 404). GET lista; POST inclui uma cidade (a mesma no serviço: 409).
 */
async function servicoDaEmpresa(empresaId: string, id: string) {
  return prisma.servico.findFirst({ where: { id, empresaId }, select: { id: true } });
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  if (!(await servicoDaEmpresa(empresaId, id))) return NextResponse.json({ erro: "Serviço não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json(await listarRegrasDoServico(empresaId, id));
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  if (!(await servicoDaEmpresa(empresaId, id))) return NextResponse.json({ erro: "Serviço não encontrado. Atualize a página." }, { status: 404 });
  const validada = validarRegraServico(await req.json().catch(() => ({})));
  if (!validada.ok) return NextResponse.json({ erro: validada.erro }, { status: 400 });
  // A cidade sai da lista nacional (IBGE): nome oficial e código
  const v = await regraComMunicipio(validada.dados);
  if (!v.ok) return NextResponse.json({ erro: v.erro }, { status: 400 });
  const ja = await prisma.servicoMunicipio.findUnique({ where: { servicoId_chave: { servicoId: id, chave: v.dados.chave } }, select: { id: true } });
  if (ja) return NextResponse.json({ erro: `${v.dados.cidade}/${v.dados.uf} já está neste serviço: edite a linha dela.` }, { status: 409 });
  const criada = await prisma.servicoMunicipio.create({ data: { empresaId, servicoId: id, ...v.dados }, select: { id: true } });
  return NextResponse.json(criada, { status: 201 });
}
