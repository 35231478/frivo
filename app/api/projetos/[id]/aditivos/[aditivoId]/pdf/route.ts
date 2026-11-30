import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { carregarDocumentoAditivo, MSG_ADITIVO_NAO_ENCONTRADO } from "@/lib/projetos/aditivo-server";
import { gerarPdfAditivo } from "@/lib/projetos/aditivo-pdf";
import { respostaPdfArquivo } from "@/lib/pdf/resposta";

type Params = { params: Promise<{ id: string; aditivoId: string }> };

/** GET ?baixar=1 — o aditivo em PDF (nunca custos). Projetos › Visualizar. */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id, aditivoId } = await params;
  const d = await carregarDocumentoAditivo({ empresaId: guard.session.user!.empresaId, projetoId: id, aditivoId });
  if (!d) return NextResponse.json({ erro: MSG_ADITIVO_NAO_ENCONTRADO }, { status: 404 });
  return respostaPdfArquivo(await gerarPdfAditivo(d), !new URL(req.url).searchParams.get("baixar"));
}
