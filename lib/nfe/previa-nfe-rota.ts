import { NextResponse } from "next/server";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { ErroNfe } from "@/lib/nfe/erro-nfe";

/** As duas rotas da prévia: a permissão (a mesma dos arquivos da nota) e o PDF na tela, sem guardar em cache */
export async function responderPrevia(gerar: (empresaId: string) => Promise<{ bytes: Uint8Array; nome: string }>) {
  const guard = await exigirAlgumaPermissao([["financeiro", "fiscal"], ["financeiro", "emitirNfe"]]);
  if (guard.erro) return guard.resposta;
  try {
    const { bytes, nome } = await gerar(guard.session.user!.empresaId);
    return new NextResponse(Buffer.from(bytes), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${nome}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
    });
  } catch (e) {
    if (e instanceof ErroNfe) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
