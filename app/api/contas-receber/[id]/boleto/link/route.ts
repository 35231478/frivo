import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { linkDoBoleto } from "@/lib/financeiro/boleto-link";

type Params = { params: Promise<{ id: string }> };

/** O link da página do boleto (vai no WhatsApp) e o QR do Pix, para a janela do boleto. Só boleto emitido e em aberto. */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const c = await prisma.contaReceber.findFirst({
    where: { id, empresaId: guard.session.user.empresaId, excluidaEm: null },
    select: { id: true, boletoId: true, boletoStatus: true, boletoPixCopiaECola: true },
  });
  if (!c) return NextResponse.json({ erro: "Conta não encontrada. Atualize a página." }, { status: 404 });
  if (!c.boletoId || c.boletoStatus !== "EMITIDO") return NextResponse.json({ link: null, qrPix: null });
  const base = (process.env.NEXTAUTH_URL ?? req.nextUrl.origin).replace(/\/$/, "");
  let qrPix: string | null = null;
  if (c.boletoPixCopiaECola) { try { qrPix = await QRCode.toDataURL(c.boletoPixCopiaECola, { margin: 1, width: 240 }); } catch { qrPix = null; } }
  return NextResponse.json({ link: linkDoBoleto(base, c) || null, qrPix });
}
