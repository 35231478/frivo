import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { errosDoLaudo, laudoSchema, MSG_LAUDO_NAO_ENCONTRADO } from "@/lib/pmoc-laudos";
import { editarLaudo, excluirLaudo } from "@/lib/pmoc-laudos-server";

type Params = { params: Promise<{ laudoId: string }> };

/**
 * PATCH — PMOC PR C (decisão 6): altera os DADOS do laudo (datas, laboratório, resultado, observação), com a trilha do
 * que mudou e de quem alterou. O arquivo se troca em /arquivo. Pede PMOC › Editar; só desta empresa.
 */
export async function PATCH(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("pmoc", "editar");
  if (guard.erro) return guard.resposta;
  const { laudoId } = await params;
  const parsed = laudoSchema().safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json(errosDoLaudo(parsed.error.issues), { status: 400 });
  const u = guard.session.user!;
  const r = await editarLaudo(u.empresaId, laudoId, parsed.data, { usuarioId: u.id, usuarioNome: u.name ?? "Usuário" });
  if (!r) return NextResponse.json({ erro: MSG_LAUDO_NAO_ENCONTRADO }, { status: 404 });
  return NextResponse.json(r);
}

/** DELETE — exclui o laudo (só desativa; o arquivo fica guardado), com a trilha. Pede PMOC › Excluir. */
export async function DELETE(_req: Request, { params }: Params) {
  const guard = await exigirPermissao("pmoc", "excluir");
  if (guard.erro) return guard.resposta;
  const { laudoId } = await params;
  const u = guard.session.user!;
  if (!(await excluirLaudo(u.empresaId, laudoId, { usuarioId: u.id, usuarioNome: u.name ?? "Usuário" }))) return NextResponse.json({ erro: MSG_LAUDO_NAO_ENCONTRADO }, { status: 404 });
  return NextResponse.json({ ok: true });
}
