import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { contarParaOExecutor } from "@/lib/pmoc-executor-futuras-server";

/**
 * D-19: GET ?tecnicoId=&equipeId=&item= — quantas OS futuras não iniciadas receberiam o executor escolhido na tela (o do
 * plano, ou o do item). Só leitura; a troca vai junto com o salvar do plano ou do item. Pede PMOC › Editar.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("pmoc", "editar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const q = req.nextUrl.searchParams;
  const para = { tecnicoId: q.get("tecnicoId") || null, equipeId: q.get("tecnicoId") ? null : q.get("equipeId") || null };
  const n = await contarParaOExecutor(id, guard.session.user!.empresaId, q.get("item") || null, para);
  if (n === null) return NextResponse.json({ erro: "PMOC não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json({ n });
}
