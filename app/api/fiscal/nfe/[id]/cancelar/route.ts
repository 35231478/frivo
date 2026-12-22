import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroNfe, notaNfe } from "@/lib/nfe/emissao-nfe-server";
import { cancelarNfeProduto } from "@/lib/nfe/eventos-nfe-server";

/**
 * NF-e de produto (PR4), só o sandbox do PlugNotas: cancela a NF-e emitida, dentro de 24 h da autorização, com a justificativa (15 a 255 caracteres).
 *   POST /api/fiscal/nfe/{id}/cancelar { justificativa }
 * Financeiro › Emitir NF-e; sempre a empresa da sessão. Devolve a nota como a tela mostra.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("financeiro", "emitirNfe");
  if (guard.erro) return guard.resposta;
  const corpo = (await req.json().catch(() => null)) as { justificativa?: unknown } | null;
  if (typeof corpo?.justificativa !== "string") return NextResponse.json({ erro: "Escreva a justificativa do cancelamento." }, { status: 400 });
  const { id } = await params;
  const user = guard.session.user!;
  try {
    await cancelarNfeProduto(user.empresaId, id, user.id ?? null, corpo.justificativa);
    return NextResponse.json({ nota: await notaNfe(user.empresaId, id) });
  } catch (e) {
    if (e instanceof ErroNfe) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
