/**
 * Extrato: o que cada linha traz da conta a receber ou a pagar de onde veio (DadosDoLancamento, lib/financeiro/extrato):
 * forma, origem, previsão, recorrência, agendamento e data de cadastro. Os Mais filtros e as colunas do Conta Azul que
 * olham o lançamento usam estes dados.
 *
 * Uma busca à parte, só das contas das linhas e só da empresa, para não pesar o realizado do Fluxo e o saldo das contas
 * (lib/financeiro/movimentos-server), que não precisam disso. A origem segue as regras das listas: origemFiltroDaConta
 * (receber) e origemPagarDaConta (pagar), as mesmas da coluna Origem da planilha e do filtro de cada lista.
 */
import { emLotesDeIds } from "@/lib/lotes-ids";
import { prisma } from "@/lib/prisma";
import { chaveDiaCivil, chaveDiaBR } from "@/lib/fuso";
import { origemFiltroDaConta } from "@/lib/financeiro/lista-receber";
import { origemPagarDaConta } from "@/lib/financeiro/lista-pagar";
import type { Db } from "@/lib/financeiro/movimentos-server";
import { vencimentoOriginalDa } from "@/lib/financeiro/vencimento-original";
import type { DadosDoLancamento, LinhaExtrato } from "@/lib/financeiro/extrato";

/** As linhas que vêm de uma conta a receber e as que vêm de uma conta a pagar */
const DO_RECEBER = new Set(["RECEBIMENTO", "RECEBIDA_ANTIGA", "RECEBER"]);
const DO_PAGAR = new Set(["PAGAMENTO", "PAGAR"]);
/** O vencimento original ("AAAA-MM-DD"): o gravado na primeira troca, ou o próprio vencimento (nunca mudou) */
const diaDoOriginal = (c: { dataVencimento: Date | null; vencimentoOriginal: Date | null }) => {
  const d = vencimentoOriginalDa(c);
  return d ? chaveDiaCivil(d) : null;
};

/** Os documentos de origem da conta (ou do lançamento da parcela): o bastante para origemFiltroDaConta */
const DOCUMENTOS_RECEBER = {
  medicaoId: true, orcamentoId: true, contratoId: true, projetoId: true,
  medicao: { select: { avulsa: true } }, _count: { select: { renegociadas: true } },
} as const;
/** O que a conta a receber precisa trazer do banco para a origem (origemDaContaReceber) */
export const SELECT_ORIGEM_RECEBER = { recorrenciaId: true, ...DOCUMENTOS_RECEBER, lancamento: { select: DOCUMENTOS_RECEBER } } as const;
type DocumentosDoBanco = {
  medicaoId: string | null; orcamentoId: string | null; contratoId: string | null; projetoId: string | null;
  medicao: { avulsa: boolean } | null; _count: { renegociadas: number };
};
/** A origem da conta a receber vinda do banco (SELECT_ORIGEM_RECEBER), pelas regras do filtro da lista */
export const origemDaContaReceber = (c: DocumentosDoBanco & { recorrenciaId: string | null; lancamento: DocumentosDoBanco | null }) =>
  origemFiltroDaConta({
    ...c, medicaoAvulsa: c.medicao?.avulsa,
    ehRenegociacao: c._count.renegociadas > 0 || (c.lancamento?._count.renegociadas ?? 0) > 0,
    lancamento: c.lancamento ? { ...c.lancamento, medicaoAvulsa: c.lancamento.medicao?.avulsa } : null,
  });

/** O que a conta a pagar precisa trazer do banco para a origem (origemDaContaPagar) */
export const SELECT_ORIGEM_PAGAR = {
  recorrenciaId: true, notaCompraId: true, pedidoCompraId: true, recebimentoCompraId: true, reembolsoTipo: true, despesaCampo: { select: { id: true } },
  _count: { select: { despesasReembolso: true, fechamentoLinhas: true } },
} as const;
/** A origem da conta a pagar vinda do banco (SELECT_ORIGEM_PAGAR), pelas regras do filtro da lista */
export const origemDaContaPagar = (c: {
  recorrenciaId: string | null; notaCompraId: string | null; pedidoCompraId: string | null; recebimentoCompraId: string | null; reembolsoTipo: string | null;
  despesaCampo: { id: string } | null; _count: { despesasReembolso: number; fechamentoLinhas: number };
}, deVeiculo: boolean) => origemPagarDaConta({
  ...c, deVeiculo, deComissao: c._count.fechamentoLinhas > 0,
  deDespesaCampo: !!c.despesaCampo || c._count.despesasReembolso > 0 || !!c.reembolsoTipo,
});
/** As contas a pagar (dos ids) que vieram de um documento de veículo (ele guarda o id da conta, sem FK) */
export async function contasDeVeiculo(empresaId: string, ids: string[], db: Db = prisma): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const docs = await emLotesDeIds(ids, (lote) => db.veiculoDocumento.findMany({ where: { veiculo: { empresaId }, contaPagarId: { in: lote } }, select: { contaPagarId: true } }));
  return new Set(docs.flatMap((d) => (d.contaPagarId ? [d.contaPagarId] : [])));
}

/**
 * Preenche `lancamento` em cada linha de receita ou despesa (a transferência e o saldo inicial ficam sem). A linha que
 * já tem os dados fica como está: a página marca as que mostra sem buscar de novo as que o filtro já marcou.
 */
export async function marcarDadosDoLancamento(empresaId: string, todas: LinhaExtrato[], db: Db = prisma): Promise<void> {
  const linhas = todas.filter((l) => !l.lancamento);
  const idsReceber = [...new Set(linhas.filter((l) => DO_RECEBER.has(l.origem)).map((l) => l.contaId))];
  const idsPagar = [...new Set(linhas.filter((l) => DO_PAGAR.has(l.origem)).map((l) => l.contaId))];
  const [receber, pagar, deVeiculo] = await Promise.all([
    emLotesDeIds(idsReceber, (lote) => db.contaReceber.findMany({
          where: { empresaId, id: { in: lote } },
          select: {
            id: true, formaPagamento: true, criadoEm: true, previsaoRecebimento: true, dataVencimento: true, vencimentoOriginal: true, ...SELECT_ORIGEM_RECEBER,
          },
        })),
    emLotesDeIds(idsPagar, (lote) => db.contaPagar.findMany({
          where: { empresaId, id: { in: lote } },
          select: {
            id: true, formaPagamento: true, criadoEm: true, previsaoPagamento: true, agendadoEm: true, dataVencimento: true, vencimentoOriginal: true,
            ...SELECT_ORIGEM_PAGAR,
          },
        })),
    // O documento do veículo guarda o id da conta (sem FK): a origem "Despesa de veículo"
    contasDeVeiculo(empresaId, idsPagar, db),
  ]);

  const doReceber = new Map<string, Omit<DadosDoLancamento, "agendado">>(receber.map((c) => [c.id, {
    forma: c.formaPagamento, recorrente: !!c.recorrenciaId, cadastro: chaveDiaBR(c.criadoEm),
    previsao: c.previsaoRecebimento ? chaveDiaCivil(c.previsaoRecebimento) : null,
    vencimentoOriginal: diaDoOriginal(c),
    origem: origemDaContaReceber(c),
  }]));
  const doPagar = new Map(pagar.map((c) => [c.id, {
    dados: {
      forma: c.formaPagamento, recorrente: !!c.recorrenciaId, cadastro: chaveDiaBR(c.criadoEm),
      previsao: c.previsaoPagamento ? chaveDiaCivil(c.previsaoPagamento) : null,
      vencimentoOriginal: diaDoOriginal(c),
      origem: origemDaContaPagar(c, deVeiculo.has(c.id)),
    },
    agendadoEm: c.agendadoEm,
  }]));

  for (const l of linhas) {
    if (DO_RECEBER.has(l.origem)) {
      const d = doReceber.get(l.contaId);
      if (d) l.lancamento = { ...d, agendado: false };
    } else if (DO_PAGAR.has(l.origem)) {
      const d = doPagar.get(l.contaId);
      // Agendado é a despesa em aberto já agendada no banco (o pagamento feito já saiu: não é mais agendamento)
      if (d) l.lancamento = { ...d.dados, agendado: l.origem === "PAGAR" && !!d.agendadoEm };
    }
  }
}
