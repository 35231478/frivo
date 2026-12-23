import { NextRequest } from "next/server";
import { editarCategoria, excluirCategoria } from "@/lib/financeiro/plano-categorias-server";
import { editarSchema, json, respostaErro, sessaoPlano } from "@/lib/financeiro/plano-categorias-rotas";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const s = await sessaoPlano("editar");
  if ("resposta" in s) return s.resposta;
  try {
    const d = editarSchema.parse(await req.json().catch(() => null));
    return json(await editarCategoria(s.empresaId, (await ctx.params).id, d));
  } catch (e) { return respostaErro(e); }
}

/** Grupo vazio e categoria sem uso saem de vez; categoria usada fica inativa */
export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const s = await sessaoPlano("inativar");
  if ("resposta" in s) return s.resposta;
  try {
    return json({ resultado: await excluirCategoria(s.empresaId, (await ctx.params).id, s.usuarioId) });
  } catch (e) { return respostaErro(e); }
}
