import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { excluirModelo } from "@/lib/projetos/servidor";
import { tratar } from "@/lib/projetos/rotas";

/** DELETE — exclui o modelo da empresa (as obras que já o aplicaram não mudam). Pede Projetos › Editar. */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ modeloId: string }> }) {
  const guard = await exigirPermissao("projetos", "editar");
  if (guard.erro) return guard.resposta;
  const { modeloId } = await params;
  return tratar(async () => {
    await excluirModelo(guard.session.user!.empresaId, modeloId);
    return NextResponse.json({ ok: true });
  });
}
