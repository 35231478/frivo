import { NextRequest, NextResponse } from "next/server";
import { cancelarContagemSchema } from "@/lib/estoque/contagem";
import { cancelarContagem } from "@/lib/estoque/contagem-server";
import { respostaDeErro, respostaDeValidacao, sessaoDaContagem } from "@/lib/estoque/contagem-api";

type Params = { params: Promise<{ id: string }> };

/** POST { motivo } → cancela antes de aprovar (Estoque › Aprovar contagem) */
export async function POST(req: NextRequest, { params }: Params) {
  const s = await sessaoDaContagem();
  if (s.erro) return s.resposta;
  const { id } = await params;
  const p = cancelarContagemSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return respostaDeValidacao(p.error);
  try { return NextResponse.json(await cancelarContagem(s.ator, id, p.data.motivo)); } catch (e) { return respostaDeErro(e); }
}
