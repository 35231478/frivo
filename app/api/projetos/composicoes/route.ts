import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { composicaoSchema } from "@/lib/projetos/custo";
import { criarComposicao, listarComposicoes } from "@/lib/projetos/custo-server";
import { SEM_CACHE, tratar } from "@/lib/projetos/rotas";
import { exigirCusto } from "@/lib/projetos/rotas-planilha";

/** GET — os modelos de composição da empresa (Projetos › Visualizar e Ver custo e margem). */
export async function GET() {
  const guard = await exigirCusto("visualizar");
  if (guard.erro) return guard.resposta;
  return NextResponse.json({ composicoes: await listarComposicoes(guard.session.user!.empresaId) }, { headers: SEM_CACHE });
}

/** POST — cria um modelo (Projetos › Editar e Ver custo e margem). */
export async function POST(req: NextRequest) {
  const guard = await exigirCusto("editar");
  if (guard.erro) return guard.resposta;
  const parsed = composicaoSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  return tratar(async () => NextResponse.json(await criarComposicao(guard.session.user!.empresaId, parsed.data), { status: 201 }));
}
