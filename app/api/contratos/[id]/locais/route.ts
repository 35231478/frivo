import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroLocais, incluirLocais } from "@/lib/contratos/locais-fora-server";

/**
 * "Incluir os locais": põe no contrato os locais que têm plano ativo e estão fora dele, com registro no Histórico. Só os
 * que a pessoa viu na lista. Repetir não duplica nada. Pede Contratos › Editar; contrato de outra empresa: 404.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("contratos", "editar");
  if (guard.erro) return guard.resposta;
  const lido = z.object({ unidadeIds: z.array(z.string().min(1)).min(1).max(2000) }).strict().safeParse(await req.json().catch(() => null));
  if (!lido.success) return NextResponse.json({ erro: "Informe os locais." }, { status: 400 });
  const { id } = await params, u = guard.session.user!;
  try {
    return NextResponse.json({ incluidos: await incluirLocais(u.empresaId, u.id!, id, lido.data.unidadeIds) });
  } catch (e) {
    if (e instanceof ErroLocais) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
