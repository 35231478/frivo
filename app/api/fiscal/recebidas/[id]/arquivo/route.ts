import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { arquivoDaRecebida, ErroRecebidas } from "@/lib/notas-recebidas/servidor";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/fiscal/recebidas/[id]/arquivo?tipo=xml|pdf — o XML guardado da nota recebida, ou o PDF buscado no
 * PlugNotas pelo servidor (o endereço deles exige o token, que nunca vai para o navegador). Financeiro › visualizar;
 * empresa da sessão (nota de outra empresa = 404).
 */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const tipo = req.nextUrl.searchParams.get("tipo") === "pdf" ? "pdf" : "xml";
  try {
    const a = await arquivoDaRecebida(guard.session.user!.empresaId, id, tipo);
    return new NextResponse(Buffer.from(a.bytes), {
      headers: {
        "Content-Type": a.contentType,
        "Content-Disposition": `${tipo === "pdf" ? "inline" : "attachment"}; filename="${a.nome}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    if (e instanceof ErroRecebidas) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
