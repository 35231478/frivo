import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { restaurarVersao } from "@/lib/ia/orcamento/ajuste-server";
import { erroDasVersoes, portaVersoes } from "@/lib/orcamentos/versoes-server";

/** Restaurar uma versão (em rascunho): as linhas dela voltam ao orçamento e a de agora fica guardada antes */

type Params = { params: Promise<{ id: string; versaoId: string }> };

const corpoSchema = z.object({ motivoPrecoTabela: z.string().trim().max(300).optional().nullable() }).strict();

export async function POST(req: NextRequest, { params }: Params) {
  const { id, versaoId } = await params;
  const p = await portaVersoes(id, "editar");
  if (p.erro) return p.erro;
  const parsed = corpoSchema.safeParse((await req.json().catch(() => null)) ?? {});
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  try {
    const r = await restaurarVersao(p.empresaId, id, versaoId, { id: p.usuarioId, permissoes: p.permissoes, role: p.role }, parsed.data.motivoPrecoTabela);
    return NextResponse.json({ ok: true, totalGeral: r.totalGeral });
  } catch (e) {
    return erroDasVersoes(e, "restaurar");
  }
}
