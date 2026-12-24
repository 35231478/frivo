import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { portaIaOrcamento, respostaDeErro } from "@/lib/ia/orcamento/rota";
import { marcarLevados } from "@/lib/ia/orcamento/itens-server";

/**
 * FRIVO IA, FASE 3 (Entrega B) — o editor salvou o orçamento com estas linhas da lista: elas viram "LEVADO". Só marca
 * a lista (o orçamento já foi salvo pela rota dele); linhas de outro orçamento ou empresa não mudam.
 */

type Params = { params: Promise<{ id: string }> };

const corpoSchema = z.object({ ids: z.array(z.string().min(1).max(64)).min(1).max(500) }).strict();

export async function POST(req: NextRequest, { params }: Params) {
  const { id } = await params;
  const p = await portaIaOrcamento(id, "editar");
  if (p.erro) return p.erro;
  const parsed = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  try {
    return NextResponse.json({ levados: await marcarLevados(p.empresaId, id, parsed.data.ids) });
  } catch (e) {
    return respostaDeErro(e, "levar itens");
  }
}
