import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { MSG_TEXTO_APROVADO, situacaoModeloSchema } from "@/lib/whatsapp/modelos";
import { excluirModelo, mudarSituacaoModelo } from "@/lib/whatsapp/modelos-server";

/** Ativar ou inativar e excluir um modelo (o texto aprovado pela Meta só se vê). Só "Gerenciar"; modelo de outra empresa = 404 */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("atendimento", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const parsed = situacaoModeloSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: MSG_TEXTO_APROVADO }, { status: 400 });
  const r = await mudarSituacaoModelo(guard.session.user.empresaId, id, parsed.data.ativo);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ ok: true, modelo: r.modelo });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("atendimento", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  if (!(await excluirModelo(guard.session.user.empresaId, id))) return NextResponse.json({ erro: "Modelo não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
