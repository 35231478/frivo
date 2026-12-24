import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { carregarTermo } from "@/lib/projetos/entrega-server";
import { gerarPdfTermo } from "@/lib/projetos/termo-pdf";
import { respostaPdfArquivo } from "@/lib/pdf/resposta";

/** GET ?baixar=1 — o termo de entrega em PDF, como o cliente recebe (nunca custos). Pede Projetos › Visualizar. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("projetos", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const t = await carregarTermo({ empresaId: guard.session.user!.empresaId, projetoId: id });
  if (!t) return NextResponse.json({ erro: "Obra não encontrada. Atualize a página." }, { status: 404 });
  return respostaPdfArquivo(await gerarPdfTermo(t), !new URL(req.url).searchParams.get("baixar"));
}
