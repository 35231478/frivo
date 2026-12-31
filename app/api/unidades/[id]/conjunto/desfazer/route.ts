import { NextRequest, NextResponse } from "next/server";
import { conjuntoParaDesfazer, desfazerConjunto, ErroConjunto } from "@/lib/clientes/inativar-conjunto-server";
import { pode } from "@/lib/permissoes";
import { exigirPermissao } from "@/lib/permissoes-server";

/** Desfaz a inativação em conjunto: reativa o local, os equipamentos e o plano em rascunho que saíram com ele */
export async function POST(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("clientes", "editar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const { id } = await params;
  const planos = (await conjuntoParaDesfazer(u.empresaId, id))?.planos.length ?? 0;
  if (!pode(u.permissoes, "equipamentos", "editar", u.role) || (planos && !pode(u.permissoes, "pmoc", "editar", u.role)))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  try {
    return NextResponse.json({ ok: true, ...(await desfazerConjunto({ empresaId: u.empresaId, id: u.id, name: u.name }, id)) });
  } catch (e) {
    if (e instanceof ErroConjunto) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
