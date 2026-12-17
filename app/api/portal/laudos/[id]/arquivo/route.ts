import { NextRequest, NextResponse } from "next/server";
import { respostaDoArquivo } from "@/lib/arquivos/servidor";
import { MSG_LAUDO_NAO_ENCONTRADO } from "@/lib/pmoc-laudos";
import { arquivoDoLaudo } from "@/lib/pmoc-laudos-server";
import { guardaPortalDocumentos } from "@/lib/pmoc-portal-rotas";

/** GET — PMOC PR C (C3): o arquivo do laudo da qualidade do ar de um local do cliente da sessão (portal). */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guardaPortalDocumentos();
  if (g.resposta) return g.resposta;
  const { id } = await params;
  const l = await arquivoDoLaudo(g.empresaId, id, g.clienteId, g.locais);
  if (!l) return NextResponse.json({ erro: MSG_LAUDO_NAO_ENCONTRADO }, { status: 404 });
  return respostaDoArquivo(g.empresaId, l, req.nextUrl.searchParams.get("inline") === "1");
}
