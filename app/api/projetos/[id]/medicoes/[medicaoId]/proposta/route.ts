import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { refazerProposta } from "@/lib/projetos/medicao-server";
import { tratarMedicao } from "@/lib/projetos/rotas-medicao";
import { quemDa } from "@/lib/projetos/rotas";

type Params = { params: Promise<{ id: string; medicaoId: string }> };

/** POST — refaz a proposta do rascunho pela execução até o fim do período. Projetos › Medições. */
export async function POST(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "medicoes");
  if (guard.erro) return guard.resposta;
  const { id, medicaoId } = await params;
  return tratarMedicao(async () => NextResponse.json(await refazerProposta(guard.session.user!.empresaId, id, medicaoId, quemDa(guard.session))));
}
