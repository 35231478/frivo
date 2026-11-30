import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { faturarAprovada } from "@/lib/projetos/medicao-financeiro-server";
import { tratarMedicao } from "@/lib/projetos/rotas-medicao";
import { quemDa } from "@/lib/projetos/rotas";

type Params = { params: Promise<{ id: string; medicaoId: string }> };

/** POST — a medição aprovada (antes das contas) vira conta a receber. Projetos › Medições. */
export async function POST(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "medicoes");
  if (guard.erro) return guard.resposta;
  const { id, medicaoId } = await params;
  return tratarMedicao(async () => NextResponse.json(await faturarAprovada(guard.session.user!.empresaId, id, medicaoId, quemDa(guard.session))));
}
