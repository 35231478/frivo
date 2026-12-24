import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { materiaisCampoDaOs } from "@/lib/execucao/materiais-campo";
import { escopoBarra } from "@/lib/escopo/proprios-server";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/ordens/[id]/materiais-campo — o material que os técnicos lançaram pelo app nesta OS, com quem lançou,
 * quem corrigiu ou estornou e quando (as estornadas continuam na lista, como registro). Sem valores.
 */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const linhas = await materiaisCampoDaOs(guard.session.user.empresaId, id);
  if (!linhas) return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });
  return NextResponse.json({ linhas }, { headers: { "Cache-Control": "private, no-store" } });
}
