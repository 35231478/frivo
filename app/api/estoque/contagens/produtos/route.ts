import { NextRequest, NextResponse } from "next/server";
import { produtosParaInventario } from "@/lib/estoque/contagem-server";
import { respostaDeErro, sessaoDaContagem } from "@/lib/estoque/contagem-api";

/** GET ?q=&categoria=&pagina=&todos=1 → os produtos para escolher no Novo inventário (Estoque › Aprovar contagem) */
export async function GET(req: NextRequest) {
  const s = await sessaoDaContagem();
  if (s.erro) return s.resposta;
  const sp = req.nextUrl.searchParams;
  try {
    const r = await produtosParaInventario(s.ator, { q: sp.get("q"), categoriaId: sp.get("categoria"), pagina: Number(sp.get("pagina")) || 1, todos: sp.get("todos") === "1" });
    return NextResponse.json(r, { headers: { "Cache-Control": "no-store" } });
  } catch (e) { return respostaDeErro(e); }
}
