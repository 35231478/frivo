import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getPortalSession } from "@/lib/auth-portal";
import { MSG_TROCA_PENDENTE_PORTAL } from "@/lib/portal/senha-provisoria";
import { exigirPortalNaApi } from "@/lib/portal/modulos-server";
import { STATUS_CONTA_PORTAL } from "@/lib/portal-server";
import { adaptadorDoBoleto } from "@/lib/bancos";
import { pdfDoDataUrl } from "@/lib/financeiro/boleto-situacao";

/**
 * Segunda via do boleto no portal: o PDF vem do banco na hora. Só a conta da empresa E do cliente da
 * sessão, com a permissão de ver boletos, e só o boleto que ainda vale (cancelado, vencido ou pago: 404).
 */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const sessao = await getPortalSession({ comTroca: true });
  if (!sessao?.user) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  if (sessao.user.trocarSenha) return NextResponse.json({ erro: MSG_TROCA_PENDENTE_PORTAL }, { status: 403 });
  const semModulo = await exigirPortalNaApi(sessao.user.empresaId, "financeiro");
  if (semModulo) return semModulo;
  if (!sessao.user.permissoes?.verBoletos) return NextResponse.json({ erro: "Sem permissão para ver boletos. Fale com a empresa." }, { status: 403 });

  const { id } = await params;
  const conta = await prisma.contaReceber.findFirst({
    where: {
      id, empresaId: sessao.user.empresaId, clienteId: sessao.user.clienteId, excluidaEm: null,
      status: { in: [...STATUS_CONTA_PORTAL] }, boletoStatus: "EMITIDO", boletoId: { not: null },
    },
    select: { numero: true, boletoId: true, boletoBanco: true },
  });
  if (!conta?.boletoId) return NextResponse.json({ erro: "Boleto não encontrado. Atualize a página." }, { status: 404 });

  try {
    const pdf = pdfDoDataUrl(await adaptadorDoBoleto(conta.boletoBanco).pdf(sessao.user.empresaId, conta.boletoId));
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="boleto-${conta.numero.replace(/[^\w.-]/g, "")}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return NextResponse.json({ erro: "O banco não respondeu. Tente de novo em instantes." }, { status: 502 });
  }
}
