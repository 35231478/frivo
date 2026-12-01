import { NextRequest, NextResponse } from "next/server";
import { concluirContagem } from "@/lib/estoque/contagem-server";
import { respostaDeErro, sessaoDaContagem } from "@/lib/estoque/contagem-api";

type Params = { params: Promise<{ id: string }> };

/** POST → quem conta conclui; a contagem vai para a conferência */
export async function POST(_: NextRequest, { params }: Params) {
  const s = await sessaoDaContagem();
  if (s.erro) return s.resposta;
  const { id } = await params;
  try { return NextResponse.json(await concluirContagem(s.ator, id)); } catch (e) { return respostaDeErro(e); }
}
