import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { MSG_LAUDO_NAO_ENCONTRADO } from "@/lib/pmoc-laudos";
import { trilhaDoLaudo } from "@/lib/pmoc-laudos-server";

type Params = { params: Promise<{ laudoId: string }> };

/**
 * GET ?depois=<id da última linha que a tela já tem> — decisão B (depois do PR C): o "Carregar mais" da trilha do laudo,
 * de 20 em 20, a mais nova primeiro. Pede PMOC › Visualizar (a mesma de ver o laudo); só desta empresa.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("pmoc", "visualizar");
  if (guard.erro) return guard.resposta;
  const { laudoId } = await params;
  const r = await trilhaDoLaudo(guard.session.user!.empresaId, laudoId, req.nextUrl.searchParams.get("depois") || null);
  if (!r) return NextResponse.json({ erro: MSG_LAUDO_NAO_ENCONTRADO }, { status: 404 });
  return NextResponse.json(r);
}
