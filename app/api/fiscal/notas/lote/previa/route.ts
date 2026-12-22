import { NextRequest, NextResponse } from "next/server";
import { previaDoLote } from "@/lib/nfse/lote-server";
import { guardaDoLote } from "@/lib/nfse/lote-rota";

/** O diálogo do lote: o período, quantas notas, o valor, os contadores sugeridos e o último envio deste período */
export async function GET(req: NextRequest) {
  const guard = await guardaDoLote();
  if (guard.erro) return guard.resposta;
  return NextResponse.json(await previaDoLote(guard.session.user!.empresaId, Object.fromEntries(req.nextUrl.searchParams)));
}
