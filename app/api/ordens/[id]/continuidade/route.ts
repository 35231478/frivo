import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { continuidadeDaOs } from "@/lib/os/continuidade-server";

type Params = { params: Promise<{ id: string }> };

/**
 * A26: GET /api/ordens/[id]/continuidade[?foraDe=<atividade>] — o que a nova atividade da OS já traz: a anterior (a
 * última concluída: quem fez, o resumo e o "Recado para a próxima equipe") e os equipamentos pendentes.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const r = await continuidadeDaOs(guard.session.user.empresaId, id, new URL(req.url).searchParams.get("foraDe"));
  if (!r) return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });
  return NextResponse.json(r, { headers: { "Cache-Control": "private, no-store" } });
}
