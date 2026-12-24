import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { alterarDespesa } from "@/lib/orcamentos/despesas-server";
import { despesaOrcamentoSchema as despesaSchema } from "@/lib/validations";

type Params = { params: Promise<{ id: string; despesaId: string }> };

async function guarda(id: string) {
  const guard = await exigirPermissao("orcamentos", "editar");
  if (guard.erro) return { resposta: guard.resposta };
  const foraDoEscopo = await escopoBarra("orcamento", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return { resposta: foraDoEscopo };
  return { empresaId: guard.session.user!.empresaId, usuarioId: guard.session.user!.id };
}

/** PATCH /api/orcamentos/[id]/despesas/[despesaId] — altera só o que veio (só no rascunho). */
export async function PATCH(req: NextRequest, { params }: Params) {
  const { id, despesaId } = await params;
  const g = await guarda(id);
  if (!g.empresaId) return g.resposta!;
  const parsed = despesaSchema.partial().safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  if (!Object.values(parsed.data).some((v) => v !== undefined)) return NextResponse.json({ erro: "Nada para alterar." }, { status: 400 });
  const r = await alterarDespesa(g.empresaId, id, { tipo: "editar", despesaId, dados: parsed.data }, g.usuarioId);
  return r.ok ? NextResponse.json(r) : NextResponse.json({ erro: r.erro }, { status: r.status });
}

/** DELETE /api/orcamentos/[id]/despesas/[despesaId] — remove a despesa (só no rascunho). */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const { id, despesaId } = await params;
  const g = await guarda(id);
  if (!g.empresaId) return g.resposta!;
  const r = await alterarDespesa(g.empresaId, id, { tipo: "remover", despesaId }, g.usuarioId);
  return r.ok ? NextResponse.json(r) : NextResponse.json({ erro: r.erro }, { status: r.status });
}
