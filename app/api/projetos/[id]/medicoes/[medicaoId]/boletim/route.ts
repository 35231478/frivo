import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { carregarBoletim } from "@/lib/projetos/medicao-aprovacao-server";
import { gerarPdfBoletim } from "@/lib/projetos/boletim-pdf";
import { MSG_MEDICAO_NAO_ENCONTRADA } from "@/lib/projetos/medicao-server";
import { respostaPdfArquivo } from "@/lib/pdf/resposta";

type Params = { params: Promise<{ id: string; medicaoId: string }> };

/**
 * GET ?diario=1&anotacoes=1&baixar=1 — o boletim da medição em PDF, com o diário de obra do período da medição quando
 * pedido. Projetos › Visualizar (dentro do sistema: sem assinatura).
 */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("projetos", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id, medicaoId } = await params;
  const q = new URL(req.url).searchParams;
  const diario = q.get("diario") === "1" ? { anotacoes: q.get("anotacoes") === "1" } : null;
  const b = await carregarBoletim({ empresaId: guard.session.user!.empresaId, projetoId: id, medicaoId }, new URL(req.url).origin, new Date(), { diario });
  if (!b) return NextResponse.json({ erro: MSG_MEDICAO_NAO_ENCONTRADA }, { status: 404 });
  return respostaPdfArquivo(await gerarPdfBoletim(b), !q.get("baixar"));
}
