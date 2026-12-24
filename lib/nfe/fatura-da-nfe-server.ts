/**
 * A fatura da venda só de PRODUTOS e a NF-e dela (mês de quem emite nota, 24/12). A nota de serviço autorizada conclui a
 * fatura (nº da nota, "NF emitida" e a cobrança prevista passa a "A receber"); a NF-e autorizada não fazia nada: a venda
 * de produtos ficava para sempre "A emitir", com a cobrança como prevista, e aparecia em aberto entre as notas de serviço.
 *
 * Vale para a fatura que espera a nota (PC_RECEBIDO), sem nenhum item de serviço, e cujos itens são todos da venda da
 * NF-e. Fatura com serviço continua esperando a NFS-e. A de contrato fica de fora: a nota e o boleto dela são da rotina
 * dos contratos. Só muda situação: nenhum boleto é emitido nem alterado aqui.
 *
 * Cancelada só a nota, o nº sai da fatura e ela volta a esperar a nota, como na NFS-e; a cobrança fica como está.
 */
import { prisma } from "@/lib/prisma";
import { liberarCobrancasDaMedicao, travarMedicaoComCobrancas } from "@/lib/financeiro/parcelas-server";

/** O arquivo da nota na fatura; é também o que diz que o nº veio de uma NF-e do Frivo */
export const URL_NFE_NA_FATURA = "/api/fiscal/nfe/";
const urlDaNota = (id: string) => `${URL_NFE_NA_FATURA}${id}/arquivo?tipo=pdf`;

/** NF-e autorizada: a fatura só de produtos da mesma venda fica com a nota emitida. Chamada de novo, não repete */
export async function concluirFaturaDaNfe(notaId: string): Promise<void> {
  // sem-empresa: a nota vem da emissão ou da consulta, já conferida; dela sai a empresa
  const n = await prisma.notaFiscalProduto.findUnique({
    where: { id: notaId },
    select: { id: true, empresaId: true, status: true, origem: true, numero: true, autorizadaEm: true, orcamentoId: true, contaReceber: { select: { medicaoId: true } } },
  });
  if (!n || n.status !== "CONCLUIDO" || n.origem === "DEVOLUCAO") return;
  const daVenda = [
    ...(n.contaReceber?.medicaoId ? [{ id: n.contaReceber.medicaoId }] : []),
    ...(n.orcamentoId ? [{ itens: { some: { orcamentoId: n.orcamentoId }, every: { orcamentoId: n.orcamentoId } } }] : []),
  ];
  if (!daVenda.length) return;
  const where = {
    empresaId: n.empresaId, status: "PC_RECEBIDO" as const, contratoId: null, nfNumero: null, nfs: { none: {} },
    AND: [{ OR: daVenda }, { itens: { some: { tipo: "PRODUTO" as const }, none: { tipo: "SERVICO" as const, valorTotal: { gt: 0 } } } }],
  };
  for (const { id } of await prisma.medicao.findMany({ where, select: { id: true } })) {
    await prisma.$transaction(async (tx) => {
      await travarMedicaoComCobrancas(tx, id);
      const numero = String(n.numero);
      const { count } = await tx.medicao.updateMany({ where: { ...where, id }, data: { status: "NF_EMITIDA", nfNumero: numero } });
      if (!count) return; // outra consulta chegou antes, ou alguém registrou a nota à mão
      await tx.medicaoNf.create({ data: { medicaoId: id, numero, url: urlDaNota(n.id), emitidaEm: n.autorizadaEm ?? new Date() } });
      await liberarCobrancasDaMedicao(id, tx);
    });
  }
}

/** NF-e cancelada: o nº dela sai da fatura, que volta a esperar a nota */
export async function reabrirFaturaDaNfe(notaId: string): Promise<void> {
  // sem-empresa: a nota já foi conferida por quem cancela; o endereço tem o id dela
  const nfs = await prisma.medicaoNf.findMany({ where: { url: urlDaNota(notaId) }, select: { id: true, medicaoId: true } });
  for (const nf of nfs) {
    await prisma.$transaction(async (tx) => {
      await travarMedicaoComCobrancas(tx, nf.medicaoId);
      // sem-empresa: a ligação é da nota já conferida acima
      if (!(await tx.medicaoNf.deleteMany({ where: { id: nf.id } })).count) return;
      // sem-empresa: a ligação é da nota já conferida acima
      const restantes = await tx.medicaoNf.findMany({ where: { medicaoId: nf.medicaoId }, orderBy: [{ emitidaEm: "asc" }, { id: "asc" }], select: { numero: true } });
      // sem-empresa: a ligação é da nota já conferida acima
      await tx.medicao.update({ where: { id: nf.medicaoId }, data: { nfNumero: restantes.map((x) => x.numero).join(", ") || null } });
      // sem-empresa: a ligação é da nota já conferida acima
      if (!restantes.length) await tx.medicao.updateMany({ where: { id: nf.medicaoId, status: "NF_EMITIDA" }, data: { status: "PC_RECEBIDO" } });
    });
  }
}
