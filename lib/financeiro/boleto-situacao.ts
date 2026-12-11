/**
 * Situação do boleto no banco (regra pura): o que a resposta da consulta do Inter (Cobrança v3) quer dizer
 * para a conta a receber. Usada pela conferência (webhook, "Sincronizar boletos", "Conferir no banco").
 *
 * Resposta da consulta: { cobranca: { situacao, dataSituacao, ... }, boleto: { nossoNumero, linhaDigitavel, codigoBarras }, pix: { txid, pixCopiaECola } }.
 */
import type { BoletoStatus } from "@prisma/client";

/** O pagador como o banco exige (nome, documento e endereço de cobrança). Número e bairro são opcionais. */
export interface PagadorBoleto { nome?: string | null; cpfCnpj?: string | null; cep?: string | null; endereco?: string | null; cidade?: string | null; uf?: string | null }

/**
 * O que falta no cadastro do cliente para o boleto sair (vazio = nada). Nada é inventado: sem o dado, o boleto
 * não sai e a pessoa sabe o que completar (antes o sistema mandava CEP 00000000, "Não informado" e SP).
 */
export function faltasDoPagador(p: PagadorBoleto): string[] {
  const so = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");
  const tem = (v: string | null | undefined) => !!v?.trim();
  const f: string[] = [];
  if (!tem(p.nome)) f.push("nome");
  if (![11, 14].includes(so(p.cpfCnpj).length)) f.push("CPF ou CNPJ");
  if (so(p.cep).length !== 8) f.push("CEP");
  if (!tem(p.endereco)) f.push("endereço");
  if (!tem(p.cidade)) f.push("cidade");
  if (!/^[A-Za-z]{2}$/.test((p.uf ?? "").trim())) f.push("UF");
  return f;
}

/** A frase da recusa: "Complete o cadastro do cliente para emitir o boleto: CEP, endereço." */
export const PREFIXO_FALTAS_PAGADOR = "Complete o cadastro do cliente para emitir o boleto";
export const textoFaltasDoPagador = (f: string[]) => `${PREFIXO_FALTAS_PAGADOR}: ${f.join(", ")}.`;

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
  const bruto = det?.cobranca?.dataSituacao ?? det?.cobranca?.dataHoraSituacao ?? det?.dataSituacao ?? null;
  if (typeof bruto === "string" && /^\d{4}-\d{2}-\d{2}/.test(bruto)) {
    const d = new Date(bruto.length === 10 ? `${bruto}T12:00:00.000Z` : bruto);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return reserva;
}

/**
 * Quanto o banco recebeu de verdade (com juros e multa, ou com desconto). null = a consulta não trouxe o
 * valor; aí a baixa fica pelo saldo da conta, como antes. Campo da Cobrança v3: `cobranca.valorTotalRecebido`
 * (a confirmar no ensaio do sandbox; os outros nomes são reserva).
 */
export function valorRecebidoDaConsulta(det: any): number | null {
  const c = det?.cobranca ?? det;
  for (const v of [c?.valorTotalRecebido, c?.valorRecebido, det?.valorTotalRecebido]) {
    const n = typeof v === "string" ? Number(v.replace(",", ".")) : typeof v === "number" ? v : NaN;
    if (Number.isFinite(n) && n > 0) return Math.round(n * 100) / 100;
  }
  return null;
}

/**
 * Como o dinheiro do boleto entra na conta: `valor` abate o saldo (sempre o saldo inteiro: boleto pago quita);
 * o que veio a mais é juros e multa; o que veio a menos é desconto. Sem o valor do banco: só o saldo.
 */
export function partesDoRecebimento(saldo: number, recebido: number | null): { valor: number; jurosMulta: number; desconto: number } {
  const cent = (n: number) => Math.round(n * 100);
  if (recebido === null) return { valor: saldo, jurosMulta: 0, desconto: 0 };
  const dif = cent(recebido) - cent(saldo);
  return { valor: saldo, jurosMulta: dif > 0 ? dif / 100 : 0, desconto: dif < 0 ? -dif / 100 : 0 };
}

/**
 * O dinheiro que entrou num recebimento: o valor que abateu a conta, mais juros e multa, menos desconto e tarifa (a
 * tarifa que o banco cobra sai do que entra; PR B do detalhe do lançamento). É o que bate com o extrato do banco.
 */
export const dinheiroDoRecebimento = (r: { valor: unknown; jurosMulta?: unknown; desconto?: unknown; tarifa?: unknown }) =>
  Math.round((Number(r.valor) + Number(r.jurosMulta ?? 0) - Number(r.desconto ?? 0) - Number(r.tarifa ?? 0)) * 100) / 100;

/** Os códigos do boleto (o Inter emite em segundo plano: podem chegar só na consulta seguinte) */
export function codigosDaConsulta(det: any): { nossoNumero: string | null; linhaDigitavel: string | null; codigoBarras: string | null; pixCopiaECola: string | null } {
  const txt = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  return {
    nossoNumero: txt(det?.boleto?.nossoNumero ?? det?.cobranca?.nossoNumero),
    linhaDigitavel: txt(det?.boleto?.linhaDigitavel),
    codigoBarras: txt(det?.boleto?.codigoBarras),
    // Cobrança v3: o boleto vem com Pix (`pix.pixCopiaECola`, com o `pix.txid`)
    pixCopiaECola: txt(det?.pix?.pixCopiaECola),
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
  boletoPixCopiaECola?: string | null;
  medicao?: { boletoUrl: string | null; boletoCodigoBarras: string | null } | null;
}): { url: string | null; codigo: string | null; pix: string | null } {
  if (c.boletoStatus && !boletoValeParaPagar(c.boletoStatus)) return { url: null, codigo: null, pix: null };
  if (c.boletoStatus) {
    // Boleto do banco: o PDF vem do banco na hora, pela rota do portal (a segunda via)
    const doBanco = c.id && c.boletoId ? urlPdfPortal(c.id) : null;
    return { url: c.boletoPdfUrl ?? c.boletoUrl ?? doBanco, codigo: c.boletoLinhaDigitavel ?? c.boletoCodigoBarras ?? null, pix: c.boletoPixCopiaECola ?? null };
  }
  return {
    url: c.boletoPdfUrl ?? c.boletoUrl ?? c.medicao?.boletoUrl ?? null,
    codigo: c.boletoLinhaDigitavel ?? c.boletoCodigoBarras ?? c.medicao?.boletoCodigoBarras ?? null,
    pix: null,
  };
}
