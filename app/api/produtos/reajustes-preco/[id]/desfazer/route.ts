import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { desfazerReajuste, ErroReajuste } from "@/lib/produtos/reajuste-server";

/**
 * Frente F (item 4): DESFAZER um reajuste de preço em lote. Volta ao preço de antes só quem ainda está no preço que o
 * reajuste deixou; o que mudou depois fica (e é contado). Configurações › Gerenciar, na empresa da sessão.
 */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { erro, resposta, session } = await exigirPermissao("configuracoes", "gerenciar");
  if (erro) return resposta;
  const { id } = await params;
  try {
    return NextResponse.json(await desfazerReajuste(session.user.empresaId, session.user.id, id));
  } catch (e) {
    if (e instanceof ErroReajuste) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
