import { NextRequest, NextResponse } from "next/server";
import { contextoExecucao } from "@/lib/execucao/contexto";
import { formularioSchema, respostaAcao, responderFormularioDaAtividade } from "@/lib/execucao/acoes";
import { escopoBarra } from "@/lib/escopo/proprios-server";

type Params = { params: Promise<{ id: string; atividadeId: string }> };

/** Responde UM campo do formulário vinculado ao tipo de OS: uma vez por atividade, sem equipamento. */
export async function PUT(req: NextRequest, { params }: Params) {
  const { id, atividadeId } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const ctx = await contextoExecucao(id, atividadeId);
  if (!ctx.ok) return ctx.resposta;
  const parsed = formularioSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  return respostaAcao(await responderFormularioDaAtividade(ctx, parsed.data));
}
