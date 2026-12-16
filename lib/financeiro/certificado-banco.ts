/**
 * O certificado da integração bancária (o .crt/.pem que o banco emite junto com a chave privada): a validade
 * lida do próprio arquivo, a conferência do par certificado + chave e a situação para o aviso.
 * Nada é gravado à parte: a validade sai do certificado guardado (criptografado) sempre que é pedida.
 */
import { X509Certificate, createPrivateKey } from "node:crypto";
import { situacaoCertificado } from "@/lib/nfse/regras";
import { formatarData } from "@/lib/utils";

export interface LeituraCertificado { validoAte: Date; titular: string | null }

/** A validade e o titular (CN) do certificado em PEM; ilegível: null */
export function lerCertificadoPem(pem: string | null | undefined): LeituraCertificado | null {
  if (!pem?.trim()) return null;
  try {
    const c = new X509Certificate(pem);
    const validoAte = new Date(c.validTo);
    if (Number.isNaN(validoAte.getTime())) return null;
    const cn = /(?:^|\n)CN=([^\n]+)/.exec(c.subject)?.[1]?.trim() ?? null;
    return { validoAte, titular: cn };
  } catch {
    return null;
  }
}

/** A chave privada é a deste certificado? (o par errado só falharia na primeira chamada ao banco) */
export function chaveDoCertificado(certPem: string, chavePem: string): boolean {
  try {
    return new X509Certificate(certPem).checkPrivateKey(createPrivateKey(chavePem));
  } catch {
    return false;
  }
}

/**
 * Por que o certificado (e a chave, quando vier) não pode ser salvo; null = pode. A chave é conferida com o
 * certificado novo ou, se só a chave veio, com o que já está salvo.
 */
export function motivoCertificadoRecusado(certPem: string | null, chavePem: string | null, agora: Date = new Date()): string | null {
  if (!certPem) return null;
  const lido = lerCertificadoPem(certPem);
  if (!lido) return "O arquivo enviado não é um certificado (.crt ou .pem).";
  if (lido.validoAte.getTime() < agora.getTime()) return `Este certificado venceu em ${formatarData(lido.validoAte)}: gere um novo no banco e envie.`;
  if (chavePem && !chaveDoCertificado(certPem, chavePem)) return "A chave privada não é a deste certificado: envie o par gerado junto no banco.";
  return null;
}

export interface SituacaoCertificadoBanco { validoAte: Date; dias: number; vencido: boolean; vencendo: boolean }

/** A situação do certificado guardado (30 dias de aviso, o mesmo do certificado da nota fiscal) */
export function situacaoDoCertificadoPem(pem: string | null | undefined, agora: Date = new Date()): SituacaoCertificadoBanco | null {
  const lido = lerCertificadoPem(pem);
  const sit = situacaoCertificado(lido?.validoAte ?? null, agora);
  return lido && sit ? { validoAte: lido.validoAte, ...sit } : null;
}

/** A frase da situação para a tela e o aviso */
export function textoCertificadoBanco(s: SituacaoCertificadoBanco): string {
  if (s.vencido) return `Certificado vencido em ${formatarData(s.validoAte)}. Os boletos não saem até enviar o novo.`;
  if (s.vencendo) return s.dias === 0 ? "Certificado vence hoje. Envie o novo." : `Certificado vence em ${s.dias} ${s.dias === 1 ? "dia" : "dias"} (${formatarData(s.validoAte)}). Envie o novo antes.`;
  return `Certificado válido até ${formatarData(s.validoAte)}.`;
}
