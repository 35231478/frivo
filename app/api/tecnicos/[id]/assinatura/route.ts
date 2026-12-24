import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { assinaturaTecnicoSchema, MSG_ASSINATURA_TECNICO } from "@/lib/colaborador/assinatura";
import { assinaturaAtualDoTecnico, gravarAssinaturaTecnico } from "@/lib/colaborador/assinatura-server";

type Params = { params: Promise<{ id: string }> };

/**
 * R1 "Executado por": a assinatura do colaborador, na ficha do escritório. A mesma permissão de editar o colaborador
 * (Equipes › gerenciar) e sempre da empresa da sessão: colaborador de outra empresa é a mesma 404 do inexistente.
 * PUT { assinatura: PNG data URL } grava (troca); DELETE remove. O histórico (o relatório antigo continua com a
 * assinatura da época) é do banco: lib/colaborador/assinatura-server.
 */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("equipes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  const parsed = assinaturaTecnicoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? MSG_ASSINATURA_TECNICO }, { status: 400 });
  const r = await gravarAssinaturaTecnico(empresaId, id, parsed.data.assinatura);
  if (!r.ok) return r.erro === "nao-encontrado" ? NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 }) : NextResponse.json({ erro: MSG_ASSINATURA_TECNICO }, { status: 400 });
  const atual = await assinaturaAtualDoTecnico(empresaId, id);
  return NextResponse.json({ assinatura: atual?.url ?? null, assinaturaEm: atual?.em ?? null });
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("equipes", "gerenciar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  const r = await gravarAssinaturaTecnico(empresaId, id, null);
  if (!r.ok) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json({ assinatura: null, assinaturaEm: null });
}
