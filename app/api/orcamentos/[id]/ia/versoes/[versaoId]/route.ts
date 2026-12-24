import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { portaIaOrcamento, respostaDeErro } from "@/lib/ia/orcamento/rota";
import { ErroAjuste, restaurarVersao } from "@/lib/ia/orcamento/ajuste-server";

/**
 * FRIVO IA, FASE 3 (item 6) — restaurar uma versão: as linhas dela voltam ao orçamento (em rascunho), e a versão de
 * agora fica guardada antes (dá para voltar).
 */

type Params = { params: Promise<{ id: string; versaoId: string }> };

const corpoSchema = z.object({ motivoPrecoTabela: z.string().trim().max(300).optional().nullable() }).strict();

export async function POST(req: NextRequest, { params }: Params) {
  const { id, versaoId } = await params;
  const p = await portaIaOrcamento(id, "editar");
  if (p.erro) return p.erro;
  const parsed = corpoSchema.safeParse((await req.json().catch(() => null)) ?? {});
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const u = (await auth())?.user;
  try {
    const r = await restaurarVersao(p.empresaId, id, versaoId, { id: p.usuarioId, permissoes: u?.permissoes, role: u?.role }, parsed.data.motivoPrecoTabela);
    return NextResponse.json({ ok: true, totalGeral: r.totalGeral });
  } catch (e) {
    if (e instanceof ErroAjuste) return NextResponse.json({ erro: e.message, ...(e.precoTabela ? { precoTabela: true } : {}) }, { status: e.status });
    return respostaDeErro(e, "restaurar versão");
  }
}
