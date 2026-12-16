/**
 * A situação de cada banco do registro para a tela de Integrações bancárias (um cartão por banco). Só a empresa
 * de quem chamou; nunca devolve segredo (só se há ou não).
 */
import { prisma } from "@/lib/prisma";
import { descriptografar } from "@/lib/crypto";
import { situacaoDoCertificadoPem } from "@/lib/financeiro/certificado-banco";
import { BANCOS_COBRANCA, faltasDoInter, situacaoDoBanco, type IdBancoCobranca, type SituacaoBanco } from "@/lib/bancos/registro";

export interface CartaoBanco {
  id: IdBancoCobranca;
  nome: string;
  compe: string;
  disponivel: boolean;
  situacao: SituacaoBanco | null;
  ambiente: "SANDBOX" | "PRODUCAO" | null;
  /** A conta do Frivo em que o dinheiro do boleto cai */
  conta: { id: string; nome: string } | null;
  ultimoAviso: string | null;
  webhookRegistradoEm: string | null;
}

function certificadoDe(cifrado: string | null, agora: Date) {
  try { return situacaoDoCertificadoPem(descriptografar(cifrado), agora); } catch { return null; }
}

/** O estado da integração do Inter (o mesmo que o cartão e a gaveta mostram) */
export function situacaoDoInter(reg: {
  ativo: boolean; clientId: string | null; clientSecret: string | null; certificado: string | null; chavePrivada: string | null;
  contaCorrente: string | null; ultimoErro: string | null;
} | null, agora: Date = new Date()): SituacaoBanco {
  if (!reg) return situacaoDoBanco({ configurada: false, ativo: false, faltas: [], ultimoErro: null, certificado: null });
  const configurada = !!(reg.clientId || reg.clientSecret || reg.certificado || reg.chavePrivada || reg.contaCorrente);
  return situacaoDoBanco({
    configurada,
    ativo: reg.ativo,
    faltas: faltasDoInter({ clientId: reg.clientId, temSecret: !!reg.clientSecret, temCertificado: !!reg.certificado, temChave: !!reg.chavePrivada, contaCorrente: reg.contaCorrente }),
    ultimoErro: reg.ultimoErro,
    certificado: certificadoDe(reg.certificado, agora),
  });
}

export async function cartoesDosBancos(empresaId: string, agora: Date = new Date()): Promise<CartaoBanco[]> {
  const inter = await prisma.integracaoInter.findUnique({
    where: { empresaId },
    include: { contaBancaria: { select: { id: true, nome: true, ativo: true } } },
  });
  return BANCOS_COBRANCA.map((b): CartaoBanco => {
    const base = { id: b.id, nome: b.nome, compe: b.compe, disponivel: b.disponivel };
    if (b.id !== "INTER" || !b.disponivel) return { ...base, situacao: null, ambiente: null, conta: null, ultimoAviso: null, webhookRegistradoEm: null };
    const conta = inter?.contaBancaria?.ativo ? { id: inter.contaBancaria.id, nome: inter.contaBancaria.nome } : null;
    return {
      ...base,
      situacao: situacaoDoInter(inter, agora),
      ambiente: inter ? inter.ambiente : null,
      conta,
      ultimoAviso: inter?.ultimoAvisoEm?.toISOString() ?? null,
      webhookRegistradoEm: inter?.webhookRegistradoEm?.toISOString() ?? null,
    };
  });
}
