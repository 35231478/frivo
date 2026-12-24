import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { respostaAnexo } from "@/lib/anexos-server";
import { respostaDoArquivo } from "@/lib/arquivos/servidor";
import { arquivoDaArtDoPlano } from "@/lib/arts/art-server";
import { ondePlanoDoPortal } from "@/lib/pmoc-portal-server";
import { guardaPortalDocumentos } from "@/lib/pmoc-portal-rotas";

/** GET — PMOC PR C (C1): o arquivo da ART do plano, para o cliente no portal (o mesmo filtro do documento). */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guardaPortalDocumentos();
  if (g.resposta) return g.resposta;
  const { id } = await params;
  const p = await prisma.pmoc.findFirst({ where: { id, ...ondePlanoDoPortal(g.empresaId, g.clienteId, new Date(), g.locais) }, select: { artId: true, clienteId: true, contratoId: true, unidadeId: true, artArquivo: true, artArquivoNome: true } });
  // Anotações 01/12 (D): a ART do cadastro manda; sem arquivo nela, o anexo antigo do plano
  const doCadastro = p?.artId ? await arquivoDaArtDoPlano(g.empresaId, p.artId, p) : null;
  if (doCadastro) return respostaDoArquivo(g.empresaId, doCadastro, req.nextUrl.searchParams.get("inline") === "1");
  if (!p?.artArquivo) return NextResponse.json({ erro: "Este plano não tem o arquivo da ART." }, { status: 404 });
  return respostaAnexo({ nome: p.artArquivoNome ?? "ART", conteudo: p.artArquivo }, req.nextUrl.searchParams.get("inline") === "1");
}
