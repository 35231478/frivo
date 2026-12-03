import { NextRequest, NextResponse } from "next/server";
import { contagemParaContar, conferenciaDaContagem, excluirContagem } from "@/lib/estoque/contagem-server";
import { respostaDeErro, sessaoDaContagem } from "@/lib/estoque/contagem-api";

type Params = { params: Promise<{ id: string }> };

/** GET /api/estoque/contagens/:id?para=contar|conferir — contar: às cegas (sem saldo nem custo); conferir: do gestor */
export async function GET(req: NextRequest, { params }: Params) {
  const s = await sessaoDaContagem();
  if (s.erro) return s.resposta;
  const { id } = await params;
  try {
    const r = req.nextUrl.searchParams.get("para") === "conferir" ? await conferenciaDaContagem(s.ator, id) : await contagemParaContar(s.ator, id);
    return NextResponse.json(r, { headers: { "Cache-Control": "no-store" } });
  } catch (e) { return respostaDeErro(e); }
}

/** DELETE — exclui a contagem sem nenhum item contado (Estoque › Aprovar contagem). Com item contado: 409, cancelar. */
export async function DELETE(_req: NextRequest, { params }: Params) {
  const s = await sessaoDaContagem();
  if (s.erro) return s.resposta;
  const { id } = await params;
  try { return NextResponse.json(await excluirContagem(s.ator, id)); } catch (e) { return respostaDeErro(e); }
}
