import { NextResponse, type NextRequest } from "next/server";
import { ErroDocumento, viaNoApp } from "@/lib/documentos/documentos-server";
import { guardaDosMeusDocumentos } from "@/lib/tecnico/documentos-app";
import { respostaPdfArquivo } from "@/lib/pdf/resposta";

/** A via assinada, para a própria pessoa baixar no app. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guardaDosMeusDocumentos();
  if (g.resposta) return g.resposta;
  const { id } = await params;
  try { return respostaPdfArquivo(await viaNoApp(id, g.empresaId, g.colaboradorId), false); }
  catch (e) {
    if (e instanceof ErroDocumento) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
