/**
 * QA-65: a forma de pagamento que o "Informar recebimento" da fatura/medição já traz escolhida.
 *  1. a forma já gravada na conta a receber da fatura (alguém informou lá);
 *  2. senão, a do orçamento aprovado que a fatura cobra (direto, ou pela OS gerada dele): "PIX" no orçamento = PIX;
 *  3. senão (orçamento sem forma, forma que não diz o meio, orçamentos com formas diferentes) = null, e a tela segue
 *     com o padrão de sempre.
 * Leitura pura: nada é gravado; a forma só vai para a conta quando a pessoa confirma o recebimento.
 */
import { prisma } from "@/lib/prisma";
import { orcamentosDaMedicao } from "@/lib/financeiro-server";
import { formaRecebimentoDoOrcamento, type FormaRecebimento } from "@/lib/orcamentos/forma-pagamento";

const umaSo = <T,>(v: (T | null | undefined)[]): T | null => {
  const s = [...new Set(v.filter((x): x is T => x != null))];
  return s.length === 1 ? s[0] : null;
};

export async function formaRecebimentoDaMedicao(medicaoId: string, empresaId: string): Promise<FormaRecebimento | null> {
  const m = await prisma.medicao.findFirst({
    where: { id: medicaoId, empresaId },
    select: {
      itens: { select: { orcamentoId: true, ordemServicoId: true } },
      relatorios: { select: { ordemServicoId: true } },
      contasReceber: { where: { excluidaEm: null, status: { not: "CANCELADO" } }, select: { formaPagamento: true } },
    },
  });
  if (!m) return null;
  const daConta = umaSo(m.contasReceber.map((c) => c.formaPagamento));
  if (daConta) return daConta;
  const ids = await orcamentosDaMedicao(prisma, m);
  if (!ids.length) return null;
  const orcs = await prisma.orcamento.findMany({ where: { id: { in: ids }, empresaId }, select: { formaPagamento: true } });
  return umaSo(orcs.map((o) => formaRecebimentoDoOrcamento(o.formaPagamento)));
}
