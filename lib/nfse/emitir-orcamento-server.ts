import { prisma } from "@/lib/prisma";
import { faturamentoDaOrigem } from "@/lib/faturamento-os";
import { emitirNfseDaFatura } from "@/lib/nfse/emitir-lote-server";
import { falha, type ContextoItem, type ResultadoItem } from "@/lib/acoes-massa/regras";

/**
 * "Gerar notas fiscais de serviço" na lista de Orçamentos e vendas: a NFS-e sai da fatura da venda, pela mesma emissão
 * do botão dela (lib/nfse/emitir-lote-server). Faturada em partes, cada fatura tem a sua nota.
 */
export async function emitirNfseDoOrcamento(id: string, ctx: ContextoItem): Promise<ResultadoItem> {
  const orc = await prisma.orcamento.findFirst({ where: { id, empresaId: ctx.empresaId }, select: { status: true, tipo: true, totalGeral: true, _count: { select: { servicos: true } } } });
  if (!orc) return falha("nao_encontrado", "Registro não encontrado. Atualize a página.");
  if (orc.tipo !== "COMUM") return falha("bloqueado", "Proposta de contrato: a nota sai da fatura do contrato.");
  if (!["APROVADO", "CONVERTIDA"].includes(orc.status)) return falha("bloqueado", "Só a venda aprovada emite nota.");
  if (!orc._count.servicos) return falha("bloqueado", "Sem serviço: emita a NF-e de produto na aba Cobrança.");
  const { faturas } = await faturamentoDaOrigem(prisma, { orcamentoId: id }, Number(orc.totalGeral));
  if (!faturas.length) return falha("bloqueado", "Sem fatura: use Faturar na aba Cobrança.");
  const resultados: ResultadoItem[] = [];
  for (const f of faturas) resultados.push(await emitirNfseDaFatura(f.id, ctx));
  // Uma saiu: vale o resultado dela; nenhuma: o motivo da primeira
  return resultados.find((r) => r.ok) ?? resultados[0];
}
