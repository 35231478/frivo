import { NextRequest, NextResponse } from "next/server";
import { desvincularOs } from "@/lib/projetos/os-server";
import { tratar } from "@/lib/projetos/rotas";
import { atorDa, exigirObraEOs } from "@/lib/projetos/rotas-os";

/** DELETE — desliga da obra a OS ligada à mão (a gerada pela etapa se cancela). Projetos › Editar e OS › Editar. */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string; vinculoId: string }> }) {
  const guard = await exigirObraEOs("editar", "editar");
  if (guard.erro) return guard.resposta;
  const { id, vinculoId } = await params;
  return tratar(async () => {
    await desvincularOs(id, vinculoId, atorDa(guard.session));
    return NextResponse.json({ ok: true });
  });
}
