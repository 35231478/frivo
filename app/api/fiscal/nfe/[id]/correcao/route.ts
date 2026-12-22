import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroNfe, notaNfe } from "@/lib/nfe/emissao-nfe-server";
import { corrigirNfeProduto } from "@/lib/nfe/eventos-nfe-server";

/**
 * NF-e de produto (PR4), só o sandbox do PlugNotas: carta de correção da NF-e emitida (dentro de 30 dias, até 20; a nova substitui a anterior).
 *   POST /api/fiscal/nfe/{id}/correcao { correcao }
 * Financeiro › Emitir NF-e; sempre a empresa da sessão. Devolve a nota como a tela mostra.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("financeiro", "emitirNfe");
  if (guard.erro) return guard.resposta;
  const corpo = (await req.json().catch(() => null)) as { correcao?: unknown } | null;
  if (typeof corpo?.correcao !== "string") return NextResponse.json({ erro: "Escreva a correção." }, { status: 400 });
  const { id } = await params;
  const user = guard.session.user!;
  try {
    await corrigirNfeProduto(user.empresaId, id, user.id ?? null, corpo.correcao);
    return NextResponse.json({ nota: await notaNfe(user.empresaId, id) });
  } catch (e) {
    if (e instanceof ErroNfe) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
