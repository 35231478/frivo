import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDaValidacao, reenvioNfeSchema } from "@/lib/nfe/entrada-nfe";
import { ErroNfe, reenviarNfeProduto } from "@/lib/nfe/emissao-nfe-server";

/**
 * NF-e de produto (PR3): a nota com falha vai de novo, com o mesmo número, refeita a partir da origem e das regras de
 * agora (depois de corrigido o cliente, o produto ou a regra). Financeiro › Emitir NF-e.
 *
 *   POST /api/fiscal/nfe/{id}/reenviar { naturezaId?, linhas?, valorFrete?, valorDesconto?, transporte?, informacoesComplementares? }
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("financeiro", "emitirNfe");
  if (guard.erro) return guard.resposta;
  const parsed = reenvioNfeSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: erroDaValidacao(parsed.error) }, { status: 400 });
  const { id } = await params;
  const user = guard.session.user!;
  try {
    return NextResponse.json({ nota: await reenviarNfeProduto(user.empresaId, id, user.id ?? null, parsed.data) });
  } catch (e) {
    if (e instanceof ErroNfe) return NextResponse.json({ erro: e.message, pendencias: e.pendencias }, { status: e.status });
    throw e;
  }
}
