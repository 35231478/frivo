import { NextRequest, NextResponse } from "next/server";
import { ErroConjunto, inativarConjunto } from "@/lib/clientes/inativar-conjunto-server";
import { pode } from "@/lib/permissoes";
import { exigirPermissao } from "@/lib/permissoes-server";

const ids = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 5000 && v.every((x) => typeof x === "string" && !!x);

/**
 * Inativa o local com os equipamentos e o plano em rascunho. O corpo traz os ids que a prévia mostrou (GET …/impacto).
 * Permissões: as de inativar cada um (Clientes › Editar, Equipamentos › Excluir e, com plano, PMOC › Excluir).
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("clientes", "editar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const corpo = await req.json().catch(() => null);
  if (!ids(corpo?.equipamentos) || !ids(corpo?.planos)) return NextResponse.json({ erro: "Abra a prévia de novo antes de inativar." }, { status: 400 });
  if (!pode(u.permissoes, "equipamentos", "excluir", u.role) || (corpo.planos.length && !pode(u.permissoes, "pmoc", "excluir", u.role)))
    return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  try {
    return NextResponse.json({ ok: true, ...(await inativarConjunto({ empresaId: u.empresaId, id: u.id, name: u.name }, (await params).id, corpo)) });
  } catch (e) {
    if (e instanceof ErroConjunto) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
