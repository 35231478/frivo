import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroManual, receberParte } from "@/lib/manuais/servidor";
import { BYTES_PARTE, MSG } from "@/lib/manuais/regras";

/**
 * POST /api/manuais/partes?envio=&parte=&partes= (Equipamentos › Editar): uma parte do PDF grande, de até 3 MB (corpo:
 * os bytes), direto para o armazenamento. Reenviar a mesma parte não duplica: com internet ruim, continua de onde parou.
 */
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("equipamentos", "editar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  if (Number(req.headers.get("content-length") ?? 0) > BYTES_PARTE) return NextResponse.json({ erro: MSG.pdfGrande }, { status: 413 });
  const q = req.nextUrl.searchParams;
  const parte = Number(q.get("parte") ?? NaN);
  try {
    const bytes = new Uint8Array(await req.arrayBuffer().catch(() => new ArrayBuffer(0)));
    await receberParte(u.empresaId, u.id, { envio: q.get("envio") ?? "", parte, partes: Number(q.get("partes")), bytes });
    return NextResponse.json({ recebida: parte });
  } catch (e) {
    if (e instanceof ErroManual) return NextResponse.json({ erro: e.message }, { status: e.status });
    console.error("[manuais] parte não gravada:", e);
    return NextResponse.json({ erro: MSG.naoGravado }, { status: 500 });
  }
}
