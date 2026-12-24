import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { composicaoSchema } from "@/lib/projetos/custo";
import { editarComposicao, excluirComposicao } from "@/lib/projetos/custo-server";
import { tratar } from "@/lib/projetos/rotas";
import { exigirCusto } from "@/lib/projetos/rotas-planilha";

type Params = { params: Promise<{ composicaoId: string }> };
const edicaoSchema = composicaoSchema.and(z.object({ ativo: z.boolean().optional() }));

/** PUT — edita o modelo e a lista de itens; as obras que já o aplicaram não mudam (Projetos › Editar e Ver custo). */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirCusto("editar");
  if (guard.erro) return guard.resposta;
  const parsed = edicaoSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { composicaoId } = await params;
  return tratar(async () => NextResponse.json(await editarComposicao(guard.session.user!.empresaId, composicaoId, parsed.data)));
}

/** DELETE — exclui o modelo; as obras que já o aplicaram não mudam (Projetos › Editar e Ver custo). */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const guard = await exigirCusto("editar");
  if (guard.erro) return guard.resposta;
  const { composicaoId } = await params;
  return tratar(async () => { await excluirComposicao(guard.session.user!.empresaId, composicaoId); return NextResponse.json({ ok: true }); });
}
