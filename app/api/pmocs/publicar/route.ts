import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroPublicar, completarArtPeloContrato, publicarPlano } from "@/lib/pmoc-publicar-server";

/**
 * "Publicar" na seleção da lista: um plano por chamada. O rascunho sem ART recebe a do contrato, quando ela alcança a
 * vigência; o resto das travas é o do editor. Repetir não duplica OS nem histórico. Pede PMOC › Editar.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("pmoc", "editar");
  if (guard.erro) return guard.resposta;
  const lido = z.object({ pmocId: z.string().min(1) }).strict().safeParse(await req.json().catch(() => null));
  if (!lido.success) return NextResponse.json({ erro: "Informe o plano." }, { status: 400 });
  try {
    await completarArtPeloContrato(guard.session.user!.empresaId, lido.data.pmocId);
    return NextResponse.json(await publicarPlano(guard.session, lido.data.pmocId));
  } catch (e) {
    if (e instanceof ErroPublicar) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
