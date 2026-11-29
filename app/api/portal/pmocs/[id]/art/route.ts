import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { respostaAnexo } from "@/lib/anexos-server";
import { ondePlanoDoPortal } from "@/lib/pmoc-portal-server";
import { guardaPortalDocumentos } from "@/lib/pmoc-portal-rotas";

/** GET — PMOC PR C (C1): o arquivo da ART do plano, para o cliente no portal (o mesmo filtro do documento). */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guardaPortalDocumentos();
  if (g.resposta) return g.resposta;
  const { id } = await params;
  const p = await prisma.pmoc.findFirst({ where: { id, ...ondePlanoDoPortal(g.empresaId, g.clienteId, new Date()) }, select: { artArquivo: true, artArquivoNome: true } });
  if (!p?.artArquivo) return NextResponse.json({ erro: "Este plano não tem o arquivo da ART." }, { status: 404 });
  return respostaAnexo({ nome: p.artArquivoNome ?? "ART", conteudo: p.artArquivo }, req.nextUrl.searchParams.get("inline") === "1");
}
