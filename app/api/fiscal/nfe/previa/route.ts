import { NextRequest, NextResponse } from "next/server";
import { responderPrevia } from "@/lib/nfe/previa-nfe-rota";
import { previaDaOrigem } from "@/lib/nfe/previa-nfe-server";

/** GET /api/fiscal/nfe/previa?orcamento={id}: a prévia do DANFE do orçamento aprovado ainda sem nota. Não reserva número */
export async function GET(req: NextRequest) {
  const orcamento = req.nextUrl.searchParams.get("orcamento");
  if (!orcamento) return NextResponse.json({ erro: "Escolha o orçamento." }, { status: 400 });
  return responderPrevia((empresaId) => previaDaOrigem(empresaId, { tipo: "ORCAMENTO", id: orcamento }));
}
