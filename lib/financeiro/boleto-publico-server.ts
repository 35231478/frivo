/**
 * A página do boleto que o cliente abre pelo link (e-mail, WhatsApp), sem login: o que pagar, até quando, a linha
 * digitável, o Pix (QR e copia e cola) e o PDF. Mesma regra do link do PDF (lib/financeiro/boleto-link): assinado
 * para o boleto atual; cancelado, pago, vencido no banco ou trocado = não vale. Nada além do que está no boleto.
 */
import QRCode from "qrcode";
import { prisma } from "@/lib/prisma";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { STATUS_CONTA_PORTAL, getPortalBranding } from "@/lib/portal-server";
import { contaDoToken, conferirTokenDoBoleto } from "@/lib/financeiro/boleto-link";
import { chaveDiaCivil, chaveHojeBR } from "@/lib/fuso";
import { feriadosDaEmpresa } from "@/lib/atendimento/prazo-server";
import { textoSemJuros } from "@/lib/financeiro/dia-util-cobranca";
import { saldoDaConta } from "@/lib/financeiro/parcelas";

export interface BoletoPublico {
  empresa: string;
  /** O logo da empresa que cobra (o do portal ou o do cadastro); null sem logo */
  logo: string | null;
  numero: string;
  valor: number;
  vencimento: Date | null;
  /** "sem juros até hoje": venceu em fim de semana ou feriado */
  semJuros: string | null;
  linhaDigitavel: string | null;
  pix: string | null;
  /** O QR do Pix como imagem (data URL PNG); null sem Pix */
  qrPix: string | null;
  /** O PDF do banco (a rota pública de sempre) */
  urlPdf: string;
}

export async function boletoDoLink(token: string): Promise<BoletoPublico | null> {
  const id = contaDoToken(token);
  if (!id) return null;
  const c = await prisma.contaReceber.findFirst({
    where: { id, excluidaEm: null, status: { in: [...STATUS_CONTA_PORTAL] }, boletoStatus: "EMITIDO", boletoId: { not: null } },
    select: {
      numero: true, empresaId: true, valor: true, valorRecebido: true, status: true, boletoId: true, boletoVencimento: true, dataVencimento: true,
      boletoLinhaDigitavel: true, boletoCodigoBarras: true, boletoPixCopiaECola: true,
      empresa: { select: { nome: true, nomeFantasia: true } },
    },
  });
  if (!c?.boletoId || !conferirTokenDoBoleto(token, c.boletoId)) return null;
  const pix = c.boletoPixCopiaECola?.trim() || null;
  let qrPix: string | null = null;
  if (pix) { try { qrPix = await QRCode.toDataURL(pix, { margin: 1, width: 280, errorCorrectionLevel: "M" }); } catch { qrPix = null; } }
  const saldo = saldoDaConta(c), vencimento = c.boletoVencimento ?? c.dataVencimento;
  return {
    empresa: nomeExibido(c.empresa),
    logo: (await getPortalBranding(c.empresaId)).logo,
    numero: c.numero,
    valor: saldo > 0 ? saldo : Number(c.valor),
    vencimento,
    semJuros: vencimento ? textoSemJuros(chaveDiaCivil(vencimento), chaveHojeBR(), true, await feriadosDaEmpresa(prisma, c.empresaId)) : null,
    linhaDigitavel: c.boletoLinhaDigitavel ?? c.boletoCodigoBarras ?? null,
    pix,
    qrPix,
    urlPdf: `/api/publico/boleto/${token}`,
  };
}
