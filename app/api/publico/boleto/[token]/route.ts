import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { STATUS_CONTA_PORTAL } from "@/lib/portal-server";
import { adaptadorDoBoleto } from "@/lib/bancos";
import { pdfDoDataUrl } from "@/lib/financeiro/boleto-situacao";
import { contaDoToken, conferirTokenDoBoleto } from "@/lib/financeiro/boleto-link";

/**
 * O boleto pelo link do e-mail, sem login: o PDF vem do banco na hora. O link é assinado para o boleto
 * atual da conta (lib/financeiro/boleto-link); boleto cancelado, pago, vencido no banco ou trocado: 404.
 */
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const naoAchou = () => NextResponse.json({ erro: "Este boleto não vale mais. Peça um novo a quem cobrou." }, { status: 404 });
  const id = contaDoToken(token);
  if (!id) return naoAchou();

  const conta = await prisma.contaReceber.findFirst({
    where: { id, excluidaEm: null, status: { in: [...STATUS_CONTA_PORTAL] }, boletoStatus: "EMITIDO", boletoId: { not: null } },
    select: { empresaId: true, numero: true, boletoId: true, boletoBanco: true },
  });
  if (!conta?.boletoId || !conferirTokenDoBoleto(token, conta.boletoId)) return naoAchou();

  try {
    const pdf = pdfDoDataUrl(await adaptadorDoBoleto(conta.boletoBanco).pdf(conta.empresaId, conta.boletoId));
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="boleto-${conta.numero.replace(/[^\w.-]/g, "")}.pdf"`,
        "Cache-Control": "private, no-store",
        "X-Robots-Tag": "noindex",
      },
    });
  } catch {
    return NextResponse.json({ erro: "O banco não respondeu. Tente de novo em instantes." }, { status: 502 });
  }
}
