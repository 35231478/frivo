import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { modeloSchema } from "@/lib/whatsapp/modelos";
import { editarModelo, excluirModelo } from "@/lib/whatsapp/modelos-server";

/** Editar (inclusive ativar/desativar) e excluir um modelo. Só "Gerenciar"; modelo de outra empresa = 404 */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("atendimento", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const parsed = modeloSchema.partial().safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json({ erro: issue?.message ?? "Dados inválidos. Confira os campos e tente de novo.", campo: issue?.path.join(".") }, { status: 400 });
  }
  const r = await editarModelo(guard.session.user.empresaId, id, parsed.data);
  if (!r.ok) return NextResponse.json({ erro: r.erro, campo: r.campo }, { status: r.status });
  return NextResponse.json({ ok: true, modelo: r.modelo });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("atendimento", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  if (!(await excluirModelo(guard.session.user.empresaId, id))) return NextResponse.json({ erro: "Modelo não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
