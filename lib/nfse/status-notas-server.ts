import { prisma } from "@/lib/prisma";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import type { EmitenteTela } from "@/lib/nfse/emitente-server";
import { statusNfe, statusNfse, type StatusTipoNota } from "@/lib/nfse/cidade";

/**
 * Status de cada tipo de nota da empresa (22/12), para o topo de Dados fiscais: NFS-e (do emitente já carregado) e NF-e
 * de produto (inscrição estadual, naturezas, regras fiscais, NCM dos produtos ativos e o certificado). Só contagens da
 * empresa da sessão; nada é gravado.
 */
export async function statusDasNotas(empresaId: string, emitente: EmitenteTela): Promise<StatusTipoNota[]> {
  const [empresa, naturezas, regras, produtosSemNcm] = await Promise.all([
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { inscricaoEstadual: true } }),
    prisma.naturezaOperacao.count({ where: { empresaId, ativo: true } }),
    prisma.regraFiscalProduto.count({ where: { empresaId, ativo: true } }),
    prisma.produto.count({ where: { empresaId, ativo: true, OR: [{ ncm: null }, { ncm: "" }] } }),
  ]);
  return [
    statusNfse({ status: emitente.status, pendencias: emitente.pendencias, ambiente: emitente.dados.ambiente, ultimoErro: emitente.ultimoErro, href: "#emitente-nfse" }),
    statusNfe({
      inscricaoEstadual: !!empresa?.inscricaoEstadual?.replace(/\D/g, ""), naturezas, regras, produtosSemNcm,
      certificado: !!emitente.certificado && !emitente.certificado.vencido, href: hrefSecaoConfig("nfe-produto"),
    }),
  ];
}
