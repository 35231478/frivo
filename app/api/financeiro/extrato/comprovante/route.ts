import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { arquivoDeDataUrl } from "@/lib/financeiro/comprovante";
import { recusaFolhaDoPagamento } from "@/lib/financeiro/sigilo-folha-server";

/**
 * "Ver comprovante" do Extrato (docs/financeiro/paridade-demais-telas.md, Parte 1): o comprovante anexado no pagamento
 * da despesa, aberto no navegador. O mesmo registro que a ficha da despesa mostra; aqui só entrega o arquivo.
 * A permissão da tela do Extrato (Fluxo de caixa) e só pagamento de conta da empresa de quem chama.
 * GET /api/financeiro/extrato/comprovante?pagamento=<id>
 */
export async function GET(req: NextRequest) {
  const g = await exigirPermissao("financeiro", "fluxoCaixa");
  if (g.erro) return g.resposta;
  const empresaId = g.session.user!.empresaId;
  const id = new URL(req.url).searchParams.get("pagamento") ?? "";
  if (!id) return NextResponse.json({ erro: "Informe o pagamento." }, { status: 400 });
  const folha = await recusaFolhaDoPagamento(g.session.user!, [id]);
  if (folha) return folha;

  const p = await prisma.pagamentoContaPagar.findFirst({ where: { id, contaPagar: { empresaId } }, select: { comprovante: true } });
  const arquivo = p?.comprovante ? arquivoDeDataUrl(p.comprovante) : null;
  if (!arquivo) return NextResponse.json({ erro: "Este pagamento não tem comprovante." }, { status: 404 });
  return new NextResponse(new Uint8Array(arquivo.bytes), {
    headers: {
      "Content-Type": arquivo.tipo,
      "Content-Disposition": "inline",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
