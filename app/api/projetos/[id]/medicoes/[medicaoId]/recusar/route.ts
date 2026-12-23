import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { recusaSchema } from "@/lib/projetos/medicao";
import { recusarNoEscritorio } from "@/lib/projetos/medicao-aprovacao-server";
import { tratarMedicao } from "@/lib/projetos/rotas-medicao";
import { quemDa } from "@/lib/projetos/rotas";

type Params = { params: Promise<{ id: string; medicaoId: string }> };

/** POST { motivo } — registra a recusa do cliente: a medição volta a rascunho. Projetos › Medições. */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "medicoes");
  if (guard.erro) return guard.resposta;
  const parsed = recusaSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const { id, medicaoId } = await params;
  return tratarMedicao(async () => NextResponse.json(await recusarNoEscritorio(guard.session.user!.empresaId, id, medicaoId, parsed.data.motivo, quemDa(guard.session))));
}
