import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { reabrirAditivo } from "@/lib/projetos/aditivo-server";
import { tratarMedicao } from "@/lib/projetos/rotas-medicao";
import { quemDa } from "@/lib/projetos/rotas";

type Params = { params: Promise<{ id: string; aditivoId: string }> };

/** POST — o aditivo enviado ou recusado volta a rascunho para ajustar. Projetos › Editar. */
export async function POST(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const { id, aditivoId } = await params;
  return tratarMedicao(async () => NextResponse.json(await reabrirAditivo(guard.session.user!.empresaId, id, aditivoId, quemDa(guard.session))));
}
