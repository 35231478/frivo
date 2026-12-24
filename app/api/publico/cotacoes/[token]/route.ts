import { NextRequest, NextResponse } from "next/server";
import { respostaCotacaoSchema } from "@/lib/compras/cotacao";
import { cotacaoVencidaNoLink, respostaLinkVencido } from "@/lib/publico/validade-server";
import { ErroCotacao, responderPeloLink } from "@/lib/compras/cotacao-server";

type Params = { params: Promise<{ token: string }> };

/**
 * Frente F, item 3: a resposta do fornecedor pelo link da cotação (sem login; /api/publico/ é liberada no middleware).
 * O token é da cotação daquele fornecedor: só grava os preços dela. Aceita mudar a resposta até o comprador escolher.
 *   POST { precos, prazoEntregaDias, validadeEm, frete, condicaoPagamento, observacao, respondente } → { ok }
 */
export async function POST(req: NextRequest, { params }: Params) {
  const { token } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(token)) return NextResponse.json({ erro: "Cotação não encontrada. Confira o link com a empresa." }, { status: 404 });
  if (await cotacaoVencidaNoLink(token)) return respostaLinkVencido();
  const p = respostaCotacaoSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  try {
    return NextResponse.json(await responderPeloLink(token, p.data), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof ErroCotacao) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
