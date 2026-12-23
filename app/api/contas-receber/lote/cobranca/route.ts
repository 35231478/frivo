import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { pode } from "@/lib/permissoes";
import { exigirPermissao } from "@/lib/permissoes-server";
import { MAX_LOTE } from "@/lib/financeiro/acoes-lote";
import { cobrancasDoLote } from "@/lib/financeiro/lote-cobranca-server";

export const maxDuration = 60;

const schema = z.object({
  ids: z.array(z.string().min(1).max(40)).min(1, "Nenhuma conta selecionada").max(MAX_LOTE, `No máximo ${MAX_LOTE} contas por vez.`),
}).strict();

/**
 * "Download de cobrança" das ações em lote (Contas a Receber, PR 7): devolve UM PDF com os boletos das marcadas. A mesma
 * permissão da tela e das outras ações em lote (Financeiro › Visualizar e Contas a receber); só contas da empresa de quem pede. O que ficou de
 * fora (sem boleto, de outra empresa, recusado pelo banco) vai no cabeçalho `X-Lote-Resultado` (JSON), para o resumo da
 * janela. Nenhuma conta tem boleto para baixar: 409 com o resumo em JSON.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "visualizar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  if (!pode(u.permissoes, "financeiro", "contasReceber", u.role)) return NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });
  const empresaId = guard.session.user!.empresaId;
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Pedido inválido. Atualize a página e tente de novo." }, { status: 400 });

  const r = await cobrancasDoLote({ empresaId, ids: parsed.data.ids });
  const resultado = { feitas: r.feitas, ignoradas: r.ignoradas, total: 0, resumo: { pedidas: parsed.data.ids.length, feitas: r.feitas.length, ignoradas: r.ignoradas.length } };
  if (!r.pdf) return NextResponse.json({ erro: "Nenhum boleto para baixar.", ...resultado }, { status: 409 });
  return new NextResponse(Buffer.from(r.pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="cobrancas.pdf"',
      "Cache-Control": "no-store",
      // Cabeçalho só leva ASCII: o JSON vai codificado
      "X-Lote-Resultado": encodeURIComponent(JSON.stringify(resultado)),
    },
  });
}
