import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { aplicarComposicaoSchema } from "@/lib/projetos/custo";
import { aplicarComposicaoDaEmpresa } from "@/lib/projetos/custo-server";
import { tratar } from "@/lib/projetos/rotas";
import { exigirCusto } from "@/lib/projetos/rotas-planilha";

/**
 * POST { multiplicador } — o modelo aplicado: os itens × o multiplicador, com o custo atual dos produtos, para a grade
 * (a pessoa confere e salva). Não grava. Projetos › Editar e Ver custo e margem.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ composicaoId: string }> }) {
  const guard = await exigirCusto("editar");
  if (guard.erro) return guard.resposta;
  const { composicaoId } = await params;
  const parsed = aplicarComposicaoSchema.safeParse({ ...(await req.json().catch(() => ({}))), composicaoId });
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  return tratar(async () => NextResponse.json(await aplicarComposicaoDaEmpresa(guard.session.user!.empresaId, composicaoId, parsed.data.multiplicador)));
}
