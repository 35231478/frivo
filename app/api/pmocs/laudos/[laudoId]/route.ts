import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { MSG_LAUDO_NAO_ENCONTRADO } from "@/lib/pmoc-laudos";
import { excluirLaudo } from "@/lib/pmoc-laudos-server";

type Params = { params: Promise<{ laudoId: string }> };

/** DELETE — PMOC PR C (C3): exclui o laudo (só desativa; o arquivo fica guardado). Pede PMOC › Excluir. */
export async function DELETE(_req: Request, { params }: Params) {
  const guard = await exigirPermissao("pmoc", "excluir");
  if (guard.erro) return guard.resposta;
  const { laudoId } = await params;
  if (!(await excluirLaudo(guard.session.user!.empresaId, laudoId))) return NextResponse.json({ erro: MSG_LAUDO_NAO_ENCONTRADO }, { status: 404 });
  return NextResponse.json({ ok: true });
}
