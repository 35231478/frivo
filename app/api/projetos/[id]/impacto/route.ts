import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { impactoInativar } from "@/lib/projetos/servidor";
import { SEM_CACHE, tratar } from "@/lib/projetos/rotas";

/** GET — o que acontece ao inativar o projeto (o modal de inativar mostra antes de confirmar). Pede Projetos › Excluir. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("projetos", "excluir");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  return tratar(async () => NextResponse.json(await impactoInativar(guard.session.user!.empresaId, id), { headers: SEM_CACHE }));
}
