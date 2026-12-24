import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { alterarDespesa } from "@/lib/orcamentos/despesas-server";
import { despesaOrcamentoSchema as despesaSchema } from "@/lib/validations";

type Params = { params: Promise<{ id: string }> };

/** POST /api/orcamentos/[id]/despesas — inclui uma despesa (só no rascunho; mesma permissão da edição). */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("orcamentos", "editar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("orcamento", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const parsed = despesaSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const r = await alterarDespesa(guard.session.user!.empresaId, id, { tipo: "criar", dados: parsed.data }, guard.session.user!.id);
  return r.ok ? NextResponse.json(r, { status: 201 }) : NextResponse.json({ erro: r.erro }, { status: r.status });
}
