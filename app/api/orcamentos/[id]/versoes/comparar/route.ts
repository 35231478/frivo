import { NextRequest, NextResponse } from "next/server";
import { compararDoOrcamento, erroDasVersoes, portaVersoes } from "@/lib/orcamentos/versoes-server";

/** Duas versões lado a lado: ?de=<versão>&para=<versão ou "atual"> */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await portaVersoes(id, "visualizar");
  if (p.erro) return p.erro;
  const q = req.nextUrl.searchParams;
  try {
    return NextResponse.json(await compararDoOrcamento(p.empresaId, id, q.get("de") || "atual", q.get("para") || "atual"));
  } catch (e) {
    return erroDasVersoes(e, "comparar");
  }
}
