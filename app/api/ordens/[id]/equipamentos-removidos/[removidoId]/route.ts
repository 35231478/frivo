import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { recuperarRemovido } from "@/lib/execucao/desvincular-equipamento";

type Params = { params: Promise<{ id: string; removidoId: string }> };

/**
 * POST /api/ordens/[id]/equipamentos-removidos/[removidoId] — T5: recupera o que foi apagado ao desvincular (o
 * equipamento volta à atividade com as fotos, as respostas, o formulário e os materiais). Só até a OS ser concluída.
 */
export async function POST(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const { id, removidoId } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const r = await recuperarRemovido({ empresaId: guard.session.user.empresaId, usuarioId: guard.session.user.id }, id, removidoId);
  return r.ok ? NextResponse.json({ ok: true, ...r.dados }) : NextResponse.json({ erro: r.erro, ...r.extra }, { status: r.status });
}
