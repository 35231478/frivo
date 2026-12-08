import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { pode } from "@/lib/permissoes";
import { conferenciaDaOs } from "@/lib/materiais/conferencia-server";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/ordens/[id]/conferencia-materiais — a conferência dos materiais desta OS (o aviso "Materiais a conferir" na
 * aba Materiais), pela mesma regra da fila: { conferencia: { situacao, item } | null, podeAprovar }.
 * `conferencia` null: a conferência está desligada na empresa ou a OS não entra nela (sem material e nada esperado).
 * Aprovar: POST /api/materiais/conferencia { osIds: [id] } (OS › Conferir materiais), o mesmo da aprovação em lote.
 */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const u = guard.session.user;
  const conferencia = await conferenciaDaOs(u.empresaId, u, id);
  return NextResponse.json(
    { conferencia, podeAprovar: pode(u.permissoes, "ordens", "conferirMateriais", u.role) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
