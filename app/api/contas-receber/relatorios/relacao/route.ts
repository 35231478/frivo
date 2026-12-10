import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { paramsDe } from "@/lib/listagem";
import { dadosDaRelacaoReceber } from "@/lib/financeiro/relacao-receber-server";
import { desenharRelacao } from "@/lib/financeiro/relacao-receber-pdf";

/**
 * Relatórios ▾ › Relação de contas a receber (docs/contas-receber/proposta.md, Parte 4; PR 8): o PDF da lista FILTRADA,
 * com o mesmo filtro e a mesma ordem da tela (e do Exportar), agrupada por vencimento, com subtotais, total e o filtro
 * no cabeçalho. A mesma permissão e o mesmo isolamento por empresa do Exportar.
 * GET /api/contas-receber/relatorios/relacao?mes=|de=&ate=|periodo=todos&q=&card=&contas=&clienteId=&…&ordem=&dir=
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  if (!pode(session.user!.permissoes, "financeiro", "contasReceber", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão" }, { status: 403 });

  const sp = paramsDe(new URL(req.url).searchParams) as Record<string, string | undefined>;
  const modelo = await dadosDaRelacaoReceber({ empresaId: session.user!.empresaId, sp });
  const { pdf } = await desenharRelacao(modelo);
  return new NextResponse(Buffer.from(pdf), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="relacao-contas-a-receber.pdf"',
      "Cache-Control": "no-store",
    },
  });
}
