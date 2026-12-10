import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { pode } from "@/lib/permissoes";
import { paramsDe } from "@/lib/listagem";
import { dadosDaRelacaoPagar } from "@/lib/financeiro/relacao-pagar-server";
import { desenharRelacao } from "@/lib/financeiro/relacao-receber-pdf";

/**
 * Relatórios ▾ › Relação de contas a pagar (docs/contas-pagar/proposta.md, Parte 4; P8): o PDF da lista FILTRADA, com o
 * mesmo filtro e a mesma ordem da tela (e do Exportar), agrupada por vencimento, com subtotais, total e o filtro no
 * cabeçalho. O desenho é o da Relação de contas a receber. A mesma permissão e o mesmo isolamento por empresa da lista.
 * GET /api/contas-pagar/relatorios/relacao?mes=|de=&ate=|periodo=todos&fornecedor=&card=&contas=&fornecedorId=&…&ordem=&dir=
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  if (!pode(session.user!.permissoes, "financeiro", "visualizar", session.user!.role))
    return NextResponse.json({ erro: "Sem permissão" }, { status: 403 });

  const sp = paramsDe(new URL(req.url).searchParams) as Record<string, string | undefined>;
  const modelo = await dadosDaRelacaoPagar({ empresaId: session.user!.empresaId, sp });
  const { pdf } = await desenharRelacao(modelo);
  return new NextResponse(Buffer.from(pdf), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="relacao-contas-a-pagar.pdf"',
      "Cache-Control": "no-store",
    },
  });
}
