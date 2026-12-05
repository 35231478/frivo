import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { removidosDaOs } from "@/lib/execucao/desvincular-equipamento";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/ordens/[id]/equipamentos-removidos — T5: o que foi apagado ao desvincular um equipamento desta OS (pelo app
 * ou pelo escritório) e ainda não foi recuperado. Recuperável até a OS ser concluída; nunca entra no relatório.
 */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const removidos = await removidosDaOs(guard.session.user.empresaId, id);
  return NextResponse.json({ removidos }, { headers: { "Cache-Control": "private, no-store" } });
}
