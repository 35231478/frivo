/**
 * A situação de cada banco do registro para a tela de Integrações bancárias (um cartão por banco). Só a empresa
 * de quem chamou; nunca devolve segredo (só se há ou não).
 */
import { prisma } from "@/lib/prisma";
import { descriptografar } from "@/lib/crypto";
import { situacaoDoCertificadoPem } from "@/lib/financeiro/certificado-banco";
import { condBoletoComProblema } from "@/lib/financeiro/boleto-problema";
import { BANCOS_COBRANCA, faltasDoInter, faltasDoItau, situacaoDoBanco, type IdBancoCobranca, type SituacaoBanco } from "@/lib/bancos/registro";

export interface CartaoBanco {
  id: IdBancoCobranca;
  nome: string;
  compe: string;
  disponivel: boolean;
  /** O adaptador está liberado (Testar conexão, ligar, emitir); false = só a configuração */
  emite: boolean;
  situacao: SituacaoBanco | null;
  ambiente: "SANDBOX" | "PRODUCAO" | null;
  /** A conta do Frivo em que o dinheiro do boleto cai */
  conta: { id: string; nome: string } | null;
  ultimoAviso: string | null;
  webhookRegistradoEm: string | null;
  /** Boletos deste banco com problema (lib/financeiro/boleto-problema): o cartão leva à lista filtrada */
  problemas: number;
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

/** O estado da integração do Itaú (tabela integracoes_bancarias). Sem adaptador liberado, completo = "Configurado" */
export function situacaoDoItau(reg: {
  ativo: boolean; clientId: string | null; clientSecret: string | null; certificado: string | null; chavePrivada: string | null;
  agencia: string | null; conta: string | null; carteira: string | null; ultimoErro: string | null;
} | null, emite: boolean, agora: Date = new Date()): SituacaoBanco {
  // Desligado até a credencial existir: sem nada salvo, o cartão diz o que espera
  const aguardando = (s: SituacaoBanco): SituacaoBanco => (s.motivo === "Não configurado" ? { ...s, motivo: "Desligado até a credencial do Itaú ser informada" } : s);
  if (!reg) return aguardando(situacaoDoBanco({ configurada: false, ativo: false, faltas: [], ultimoErro: null, certificado: null, emite }));
  const configurada = !!(reg.clientId || reg.clientSecret || reg.certificado || reg.chavePrivada || reg.agencia || reg.conta);
  return aguardando(situacaoDoBanco({
    configurada,
    ativo: reg.ativo,
    faltas: faltasDoItau({ clientId: reg.clientId, temSecret: !!reg.clientSecret, temCertificado: !!reg.certificado, temChave: !!reg.chavePrivada, agencia: reg.agencia, conta: reg.conta, carteira: reg.carteira }),
    ultimoErro: reg.ultimoErro,
    certificado: certificadoDe(reg.certificado, agora),
    emite,
  }));
}

export async function cartoesDosBancos(empresaId: string, agora: Date = new Date()): Promise<CartaoBanco[]> {
  const [inter, outros] = await Promise.all([
    prisma.integracaoInter.findUnique({
      where: { empresaId },
      include: { contaBancaria: { select: { id: true, nome: true, ativo: true } } },
    }),
    prisma.integracaoBancaria.findMany({
      where: { empresaId },
      include: { contaBancaria: { select: { id: true, nome: true, ativo: true } } },
    }),
  ]);
  // Os boletos com problema de cada banco (o boleto sem banco gravado é do Inter, os de antes)
  const porBanco = await prisma.contaReceber.groupBy({
    by: ["boletoBanco"], where: { empresaId, excluidaEm: null, ...condBoletoComProblema(agora) }, _count: { _all: true },
  });
  const problemasDe = (id: IdBancoCobranca) =>
    porBanco.filter((g) => (g.boletoBanco ?? "INTER") === id).reduce((n, g) => n + g._count._all, 0);
  return BANCOS_COBRANCA.map((b): CartaoBanco => {
    const base = { id: b.id, nome: b.nome, compe: b.compe, disponivel: b.disponivel, emite: b.emite, problemas: problemasDe(b.id) };
    if (!b.disponivel) return { ...base, situacao: null, ambiente: null, conta: null, ultimoAviso: null, webhookRegistradoEm: null };
    if (b.id !== "INTER") {
      // Os outros bancos: integracoes_bancarias (o Itaú primeiro)
      const reg = outros.find((o) => o.banco === b.id) ?? null;
      return {
        ...base,
        situacao: situacaoDoItau(reg, b.emite, agora),
        ambiente: reg ? (reg.ambiente === "PRODUCAO" ? "PRODUCAO" : "SANDBOX") : null,
        conta: reg?.contaBancaria?.ativo ? { id: reg.contaBancaria.id, nome: reg.contaBancaria.nome } : null,
        ultimoAviso: reg?.ultimoAvisoEm?.toISOString() ?? null,
        webhookRegistradoEm: reg?.webhookRegistradoEm?.toISOString() ?? null,
      };
    }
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
