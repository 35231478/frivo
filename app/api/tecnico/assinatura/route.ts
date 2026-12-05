import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { exigirPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { MSG_SEM_TECNICO, tecnicoDaSessao } from "@/lib/tecnico/sessao";
import { assinaturaTecnicoSchema, MSG_MINHA_ASSINATURA } from "@/lib/tecnico/assinatura-tecnico";

/**
 * T2 (22) — "Minha assinatura" no Perfil do app: a assinatura do PRÓPRIO colaborador (o técnico da sessão, da empresa
 * da sessão). GET devolve a atual; PUT grava (desenhar a primeira vez ou refazer). Ninguém grava a de outro por aqui.
 */
async function guarda() {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return { resposta: guard.resposta };
  const semApp = await exigirModuloNaApi(guard.session.user.empresaId, "app-tecnico");
  if (semApp) return { resposta: semApp };
  const t = await tecnicoDaSessao(guard.session);
  if (!t) return { resposta: NextResponse.json({ erro: MSG_SEM_TECNICO }, { status: 404 }) };
  return { empresaId: guard.session.user.empresaId, tecnicoId: t.id };
}

export async function GET() {
  const g = await guarda();
  if ("resposta" in g) return g.resposta;
  const t = await prisma.tecnico.findFirst({ where: { id: g.tecnicoId, empresaId: g.empresaId }, select: { assinaturaUrl: true } });
  return NextResponse.json({ assinatura: t?.assinaturaUrl ?? null }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function PUT(req: NextRequest) {
  const g = await guarda();
  if ("resposta" in g) return g.resposta;
  const corpo = await req.json().catch(() => null);
  const d = assinaturaTecnicoSchema.safeParse(corpo);
  if (!d.success) return NextResponse.json({ erro: d.error.issues[0]?.message ?? MSG_MINHA_ASSINATURA }, { status: 400 });
  const { count } = await prisma.tecnico.updateMany({ where: { id: g.tecnicoId, empresaId: g.empresaId }, data: { assinaturaUrl: d.data.assinatura } });
  if (!count) return NextResponse.json({ erro: MSG_SEM_TECNICO }, { status: 404 });
  return NextResponse.json({ ok: true, assinatura: d.data.assinatura });
}
