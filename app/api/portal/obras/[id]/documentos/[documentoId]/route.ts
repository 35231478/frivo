import { NextRequest, NextResponse } from "next/server";
import { respostaDoArquivo } from "@/lib/arquivos/servidor";
import { documentoDoPortal, guardaPortalObras } from "@/lib/projetos/portal-server";

/**
 * GET — o documento da obra marcado como visível ao cliente (?inline=1 abre no navegador). Só da obra do cliente da
 * sessão, visível no portal, com "Ver histórico de OS" e "Ver documentos".
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string; documentoId: string }> }) {
  const g = await guardaPortalObras();
  if (g.resposta) return g.resposta;
  const { id, documentoId } = await params;
  const a = await documentoDoPortal(g.acesso, id, documentoId);
  if (!a) return NextResponse.json({ erro: "Documento não encontrado. Atualize a página." }, { status: 404 });
  return respostaDoArquivo(g.acesso.empresaId, a, req.nextUrl.searchParams.get("inline") === "1");
}
