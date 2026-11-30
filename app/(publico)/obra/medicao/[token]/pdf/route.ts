import { NextRequest, NextResponse } from "next/server";
import { carregarBoletim } from "@/lib/projetos/medicao-aprovacao-server";
import { gerarPdfBoletim } from "@/lib/projetos/boletim-pdf";
import { respostaPdfArquivo } from "@/lib/pdf/resposta";

/** GET — o boletim da medição em PDF, pelo link público (?baixar=1 baixa). Nunca custos. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const b = await carregarBoletim({ token }, new URL(req.url).origin);
  if (!b) return NextResponse.json({ erro: "Medição não encontrada." }, { status: 404 });
  return respostaPdfArquivo(await gerarPdfBoletim(b), !new URL(req.url).searchParams.get("baixar"));
}
