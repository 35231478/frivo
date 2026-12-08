/**
 * Situação do boleto no banco (regra pura): o que a resposta da consulta do Inter (Cobrança v3) quer dizer
 * para a conta a receber. Usada pela conferência (webhook, "Sincronizar boletos", "Conferir no banco").
 *
 * Resposta da consulta: { cobranca: { situacao, dataSituacao, ... }, boleto: { nossoNumero, linhaDigitavel, codigoBarras } }.
 */
import type { BoletoStatus } from "@prisma/client";

/** Situações do Inter que valem como pagamento */
export const SITUACOES_PAGAS = ["RECEBIDO", "MARCADO_RECEBIDO", "PAGO"];

export type Conferencia = "PAGO" | "CANCELADO" | "VENCIDO" | "EM_ABERTO" | "DESCONHECIDA";

/** A situação do Inter (texto) traduzida para o que a conta faz com ela */
export function conferenciaDaSituacao(situacao: string | null | undefined): Conferencia {
  const s = String(situacao ?? "").trim().toUpperCase();
  if (SITUACOES_PAGAS.includes(s)) return "PAGO";
  if (s === "CANCELADO") return "CANCELADO";
  if (s === "EXPIRADO") return "VENCIDO";
  if (s === "A_RECEBER" || s === "ATRASADO" || s === "EM_PROCESSAMENTO" || s === "PROTESTO") return "EM_ABERTO";
  return "DESCONHECIDA";
}

/** A situação que veio na consulta (a do Inter, em maiúsculas; vazia = nenhuma) */
export function situacaoDaConsulta(det: any): string {
  return String(det?.cobranca?.situacao ?? det?.situacao ?? "").trim().toUpperCase();
}

/** Dia do pagamento informado pelo banco (sem data válida: o reserva, por exemplo a do aviso ou hoje) */
export function dataDoPagamento(det: any, reserva: Date): Date {
  const bruto = det?.cobranca?.dataSituacao ?? det?.dataSituacao ?? null;
  if (typeof bruto === "string" && /^\d{4}-\d{2}-\d{2}/.test(bruto)) {
    const d = new Date(bruto.length === 10 ? `${bruto}T12:00:00.000Z` : bruto);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return reserva;
}

/** Os códigos do boleto (o Inter emite em segundo plano: podem chegar só na consulta seguinte) */
export function codigosDaConsulta(det: any): { nossoNumero: string | null; linhaDigitavel: string | null; codigoBarras: string | null } {
  const txt = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  return {
    nossoNumero: txt(det?.boleto?.nossoNumero ?? det?.cobranca?.nossoNumero),
    linhaDigitavel: txt(det?.boleto?.linhaDigitavel),
    codigoBarras: txt(det?.boleto?.codigoBarras),
  };
}

/** Rótulo da situação do boleto na tela */
export const ROTULO_BOLETO: Record<BoletoStatus, string> = {
  PENDENTE: "Pendente",
  EMITIDO: "Emitido",
  PAGO: "Pago",
  CANCELADO: "Cancelado",
  VENCIDO: "Vencido",
};

/** A segunda via do boleto no portal (o PDF vem do banco na hora) */
export const urlPdfPortal = (contaId: string) => `/api/portal/boletos/${contaId}/pdf`;

/** O PDF que o banco devolve como data URL (data:application/pdf;base64,...) em bytes */
export function pdfDoDataUrl(dataUrl: string): Buffer {
  const base64 = dataUrl.startsWith("data:") ? dataUrl.slice(dataUrl.indexOf(",") + 1) : dataUrl;
  return Buffer.from(base64, "base64");
}

/** O cliente só pode receber (portal, e-mail, WhatsApp) o código de um boleto que ainda vale */
export const boletoValeParaPagar = (status: string | null | undefined) => status === "EMITIDO";

/**
 * O boleto que o cliente vê no portal: o da conta enquanto vale no banco; conta sem boleto do banco usa o
 * link/código registrado (na conta ou na fatura). Boleto cancelado, vencido ou pago no banco: nenhum.
 */
export function boletoParaOCliente(c: {
  id?: string; boletoId?: string | null;
  boletoStatus: string | null; boletoPdfUrl: string | null; boletoUrl: string | null; boletoLinhaDigitavel: string | null; boletoCodigoBarras: string | null;
  medicao?: { boletoUrl: string | null; boletoCodigoBarras: string | null } | null;
}): { url: string | null; codigo: string | null } {
  if (c.boletoStatus && !boletoValeParaPagar(c.boletoStatus)) return { url: null, codigo: null };
  if (c.boletoStatus) {
    // Boleto do banco: o PDF vem do banco na hora, pela rota do portal (a segunda via)
    const doBanco = c.id && c.boletoId ? urlPdfPortal(c.id) : null;
    return { url: c.boletoPdfUrl ?? c.boletoUrl ?? doBanco, codigo: c.boletoLinhaDigitavel ?? c.boletoCodigoBarras ?? null };
  }
  return {
    url: c.boletoPdfUrl ?? c.boletoUrl ?? c.medicao?.boletoUrl ?? null,
    codigo: c.boletoLinhaDigitavel ?? c.boletoCodigoBarras ?? c.medicao?.boletoCodigoBarras ?? null,
  };
}
