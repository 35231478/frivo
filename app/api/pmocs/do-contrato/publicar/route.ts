import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroPublicar, publicarPlano } from "@/lib/pmoc-publicar-server";

/**
 * Publica UM plano como está gravado, sem abrir o editor ("Publicar os planos" da proposta e do contrato). As travas são
 * as mesmas do editor. Repetir não duplica OS nem histórico. Pede PMOC › Editar; plano de outra empresa: 404.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("pmoc", "editar");
  if (guard.erro) return guard.resposta;
  const parsed = z.object({ pmocId: z.string().min(1) }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: "Informe o plano." }, { status: 400 });
  try {
    return NextResponse.json(await publicarPlano(guard.session, parsed.data.pmocId));
  } catch (e) {
    if (e instanceof ErroPublicar) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
