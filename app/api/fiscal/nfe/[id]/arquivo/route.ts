import { NextRequest, NextResponse } from "next/server";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { ErroNfe } from "@/lib/nfe/erro-nfe";
import { arquivoNfe } from "@/lib/nfe/arquivos-nfe-server";
import { ehTipoArquivoNfe } from "@/lib/nfe/arquivos-nfe";

/**
 * NF-e de produto (PR5): o DANFE (PDF), o XML da nota, o XML do cancelamento e a carta de correção (PDF e XML),
 * buscados no PlugNotas (sandbox) pelo nosso servidor, com o token, e repassados aqui. Financeiro › Fiscal ou
 * Emitir NF-e; sempre a empresa da sessão.
 *
 *   GET /api/fiscal/nfe/{id}/arquivo?tipo=pdf|xml|cancelamento-xml|cce-pdf|cce-xml
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirAlgumaPermissao([["financeiro", "fiscal"], ["financeiro", "emitirNfe"]]);
  if (guard.erro) return guard.resposta;
  const tipo = req.nextUrl.searchParams.get("tipo") ?? "pdf";
  if (!ehTipoArquivoNfe(tipo)) return NextResponse.json({ erro: "Arquivo desconhecido." }, { status: 400 });
  const { id } = await params;
  try {
    const a = await arquivoNfe(guard.session.user!.empresaId, id, tipo);
    return new NextResponse(Buffer.from(a.bytes), {
      headers: {
        "Content-Type": a.contentType,
        "Content-Disposition": `${a.contentType === "application/pdf" ? "inline" : "attachment"}; filename="${a.nome}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    if (e instanceof ErroNfe) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
