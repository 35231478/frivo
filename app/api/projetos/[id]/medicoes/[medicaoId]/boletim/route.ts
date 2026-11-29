import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { carregarBoletim } from "@/lib/projetos/medicao-aprovacao-server";
import { gerarPdfBoletim } from "@/lib/projetos/boletim-pdf";
import { MSG_MEDICAO_NAO_ENCONTRADA } from "@/lib/projetos/medicao-server";
import { respostaPdfArquivo } from "@/lib/pdf/resposta";

type Params = { params: Promise<{ id: string; medicaoId: string }> };

/** GET — o boletim da medição em PDF (?baixar=1 baixa). Projetos › Visualizar. */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id, medicaoId } = await params;
  const b = await carregarBoletim({ empresaId: guard.session.user!.empresaId, projetoId: id, medicaoId }, new URL(req.url).origin);
  if (!b) return NextResponse.json({ erro: MSG_MEDICAO_NAO_ENCONTRADA }, { status: 404 });
  return respostaPdfArquivo(await gerarPdfBoletim(b), !new URL(req.url).searchParams.get("baixar"));
}
