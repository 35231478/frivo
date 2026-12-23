import { NextRequest } from "next/server";
import { alterarEExcluirCategoria, usoParaExcluir } from "@/lib/financeiro/plano-categorias-server";
import { alterarEExcluirSchema, json, respostaErro, sessaoPlano } from "@/lib/financeiro/plano-categorias-rotas";

type Ctx = { params: Promise<{ id: string }> };

/** Onde a categoria é usada e de quais operações ela é a padrão (a janela de excluir) */
export async function GET(_req: NextRequest, ctx: Ctx) {
  const s = await sessaoPlano("inativar");
  if ("resposta" in s) return s.resposta;
  try { return json(await usoParaExcluir(s.empresaId, (await ctx.params).id)); } catch (e) { return respostaErro(e); }
}

/** Alterar e excluir: tudo o que usa a categoria passa para a nova e ela sai de vez */
export async function POST(req: NextRequest, ctx: Ctx) {
  const s = await sessaoPlano("inativar");
  if ("resposta" in s) return s.resposta;
  try {
    const { novaId } = alterarEExcluirSchema.parse(await req.json().catch(() => null));
    return json(await alterarEExcluirCategoria(s.empresaId, (await ctx.params).id, novaId, s.usuarioId));
  } catch (e) { return respostaErro(e); }
}
