import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { excluirManual } from "@/lib/manuais/servidor";

type Params = { params: Promise<{ id: string }> };

/** DELETE — exclui o manual, as páginas e os códigos (Equipamentos › Excluir). Só desta empresa. */
export async function DELETE(_req: Request, { params }: Params) {
  const guard = await exigirPermissao("equipamentos", "excluir");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  if (!(await excluirManual(guard.session.user!.empresaId, id))) return NextResponse.json({ erro: "Manual não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
