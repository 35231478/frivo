import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { validarRegraIss } from "@/lib/fiscal/iss-municipio";
import { listarRegrasIss, regraComMunicipio } from "@/lib/fiscal/iss-municipio-server";

/**
 * ISS por município (anotações 01/12, B) — a tabela da empresa da sessão. Financeiro › Fiscal (NFS-e), como os Dados
 * fiscais. GET lista; POST cria uma cidade (a mesma cidade não entra duas vezes: 409).
 */
export async function GET() {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  return NextResponse.json(await listarRegrasIss(guard.session.user!.empresaId));
}

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const validada = validarRegraIss(await req.json().catch(() => ({})));
  if (!validada.ok) return NextResponse.json({ erro: validada.erro }, { status: 400 });
  // A cidade sai da lista nacional (IBGE): nome oficial e código
  const v = await regraComMunicipio(validada.dados);
  if (!v.ok) return NextResponse.json({ erro: v.erro }, { status: 400 });
  const ja = await prisma.issMunicipio.findUnique({ where: { empresaId_chave: { empresaId, chave: v.dados.chave } }, select: { id: true } });
  if (ja) return NextResponse.json({ erro: `${v.dados.cidade}/${v.dados.uf} já está na tabela: edite a linha dela.` }, { status: 409 });
  const criada = await prisma.issMunicipio.create({ data: { empresaId, ...v.dados }, select: { id: true } });
  return NextResponse.json(criada, { status: 201 });
}
