import { NextRequest, NextResponse } from "next/server";
import { decidirContagemSchema } from "@/lib/estoque/contagem";
import { decidirContagem } from "@/lib/estoque/contagem-server";
import { respostaDeErro, respostaDeValidacao, sessaoDaContagem } from "@/lib/estoque/contagem-api";

type Params = { params: Promise<{ id: string }> };

/** POST { aprovar: "todos" | ids, recontar: ids } → aprova (vira ajuste no razão) e/ou pede recontagem */
export async function POST(req: NextRequest, { params }: Params) {
  const s = await sessaoDaContagem();
  if (s.erro) return s.resposta;
  const { id } = await params;
  const p = decidirContagemSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return respostaDeValidacao(p.error);
  try { return NextResponse.json(await decidirContagem(s.ator, id, p.data)); } catch (e) { return respostaDeErro(e); }
}
