import { prisma } from "@/lib/prisma";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import type { EmitenteTela } from "@/lib/nfse/emitente-server";
import { blocosDasNotas } from "@/lib/nfse/cidade";

/** Os blocos (uma linha por função, com status e botão) e os alertas do topo de Dados fiscais */
export async function blocosFiscais(empresaId: string, emitente: EmitenteTela) {
  const [empresa, fiscal, naturezas, regras, produtosSemNcm] = await Promise.all([
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { inscricaoEstadual: true } }),
    prisma.empresaFiscal.findUnique({ where: { empresaId }, select: { recebidasAtiva: true, recebidasBuscaEm: true, recebidasErro: true, recebidasNfeEm: true } }),
    prisma.naturezaOperacao.count({ where: { empresaId, ativo: true } }),
    prisma.regraFiscalProduto.count({ where: { empresaId, ativo: true } }),
    prisma.produto.count({ where: { empresaId, ativo: true, OR: [{ ncm: null }, { ncm: "" }] } }),
  ]);
  return blocosDasNotas({
    emitente: { status: emitente.status, pendencias: emitente.pendencias, ultimoErro: emitente.ultimoErro },
    certificado: emitente.certificado ? { validoAte: emitente.certificado.validoAte, dias: emitente.certificado.dias, vencido: emitente.certificado.vencido, vencendo: emitente.certificado.vencendo } : null,
    aviso: { ativo: emitente.webhook.ativo, registradoEm: emitente.webhook.registradoEm, erro: emitente.webhook.erro, desatualizado: emitente.webhook.desatualizado },
    nfe: { inscricaoEstadual: !!empresa?.inscricaoEstadual?.replace(/\D/g, ""), naturezas, regras, produtosSemNcm },
    hrefNfe: hrefSecaoConfig("nfe-produto"),
    busca: { ativa: !!fiscal?.recebidasAtiva, ultimaEm: fiscal?.recebidasBuscaEm?.toISOString() ?? null, erro: fiscal?.recebidasErro ?? null, nfeLigada: !!fiscal?.recebidasNfeEm },
    hrefBusca: "/financeiro/notas-recebidas",
  });
}
