import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroPublicar, publicarPlano } from "@/lib/pmoc-publicar-server";

/**
 * Publica o plano como está gravado, sem abrir o editor ("Publicar os planos" da proposta e do contrato). As travas são
 * as mesmas do editor. Repetir não duplica OS nem histórico. Pede PMOC › Editar; plano de outra empresa: 404.
 */
export async function POST(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("pmoc", "editar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  try {
    return NextResponse.json(await publicarPlano(guard.session, id));
  } catch (e) {
    if (e instanceof ErroPublicar) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
