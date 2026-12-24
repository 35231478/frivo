/**
 * Visão de competência no servidor (docs/fluxo-extrato/proposta.md, Parte 5): busca só da empresa e passa pelas regras
 * puras de lib/financeiro/competencia. Uma função para a tela, o Exportar e o Imprimir.
 *
 * A busca no banco é larga (a data de competência, o vencimento, a criação e o mês de referência no período); o dia
 * exato de cada lançamento é o das regras puras.
 */
import { prisma } from "@/lib/prisma";
import { lerPeriodo, type Periodo } from "@/lib/periodo";
import { um, type ParamsUrl } from "@/lib/listagem";
import { NAO_E_RENEGOCIACAO } from "@/lib/listas/filtros";
import { origemComLink } from "@/lib/financeiro/conta-receber-gestao";
import { fornecedorDaConta } from "@/lib/financeiro/fornecedor";
import { classificacaoDoRateio } from "@/lib/financeiro/rateio-filtro";
import { linhasDoRateio, parteFiltrada, SELECT_RATEIO_PARTE } from "@/lib/financeiro/rateio-parte";
import {
  categoriasDosEncargos, encargosDaRenegociacao, encargosDoPagamento, encargosDoRecebimento, valorDoLancamentoPagar, type OperacaoEncargo, type ParteEncargo,
} from "@/lib/financeiro/encargos-baixa";
import { PAGAMENTO_VALENDO } from "@/lib/financeiro/pagamento-pagar";
import { chaveDiaBR, chaveDiaCivil } from "@/lib/fuso";
import type { LinhaRateio } from "@/lib/financeiro/rateio";
import { faixaDaColuna, FORNECEDOR_DA_CONTA, ondeCompetenciaDaReceita, type Db } from "@/lib/financeiro/movimentos-server";
import { cardCompetencia, lerOrdem, montarCompetencia, type Competencia, type EncargoCompetencia, type FiltrosCompetencia, type OrdemCompetencia, type ParcelaDaLinha } from "@/lib/financeiro/competencia";
import { noPeriodo } from "@/lib/financeiro/movimentos";
import { mudancasDaEmpresa } from "@/lib/financeiro/renegociacao-competencia-server";
import { folhaOculta } from "@/lib/financeiro/sigilo-folha-server";
import { nomeDoCliente } from "@/lib/financeiro/sem-cliente";

const somaCentavos = (valores: readonly unknown[]) => valores.reduce<number>((t, v) => t + Math.round(Number(v) * 100), 0) / 100;

export const filtrosCompetenciaDaUrl = (sp: ParamsUrl): FiltrosCompetencia => ({
  busca: um(sp.q), categoria: um(sp.categoria), centro: um(sp.centro), pessoa: um(sp.pessoa), origem: um(sp.origem),
  card: cardCompetencia(um(sp.card)),
});

/** Os pagamentos que valem, com o que mudaram no total da conta */
const BAIXAS_PAGAR = { where: PAGAMENTO_VALENDO, select: { jurosMulta: true, desconto: true } } as const;

const TEM_ENCARGO_RECEBER = { OR: [{ jurosMulta: { gt: 0 } }, { desconto: { gt: 0 } }, { tarifa: { gt: 0 } }] };
const TEM_ENCARGO_PAGAR = { OR: [{ jurosMulta: { gt: 0 } }, { desconto: { gt: 0 } }] };
const TEM_ENCARGO_RENEGOCIACAO = { OR: [{ renegJuros: { gt: 0 } }, { renegMulta: { gt: 0 } }, { renegDesconto: { gt: 0 } }] };

/**
 * Os encargos das baixas do período (juros, multa, desconto e tarifa), na data da baixa e com a categoria padrão de
 * cada um. As mesmas baixas do realizado (lib/financeiro/movimentos-server): sem estorno, sem conta cancelada ou excluída.
 */
async function encargosDasBaixas(empresaId: string, periodo: Periodo, db: Db): Promise<{ itens: EncargoCompetencia[]; rateios: Map<string, LinhaRateio[]> }> {
  const faixa = faixaDaColuna(periodo);
  const CONTA = { id: true, numero: true, descricao: true, centroCustoId: true, rateios: SELECT_RATEIO_PARTE } as const;
  const DO_RECEBER = { ...CONTA, cliente: { select: { nome: true, nomeFantasia: true } } } as const;
  const [recebimentos, pagamentos, renegociacoes, configuradas, plano] = await Promise.all([
    db.contaReceberRecebimento.findMany({
      where: { empresaId, estornadoEm: null, contaReceber: { empresaId, excluidaEm: null, status: { not: "CANCELADO" } }, AND: [TEM_ENCARGO_RECEBER, faixa("data")] },
      select: { id: true, data: true, jurosMulta: true, multa: true, desconto: true, tarifa: true, contaReceber: { select: DO_RECEBER } },
    }),
    db.pagamentoContaPagar.findMany({
      where: { ...PAGAMENTO_VALENDO, contaPagar: { empresaId, status: { not: "CANCELADO" } }, AND: [TEM_ENCARGO_PAGAR, faixa("dataPagamento")] },
      select: { id: true, dataPagamento: true, jurosMulta: true, multa: true, desconto: true, contaPagar: { select: { ...CONTA, ...FORNECEDOR_DA_CONTA } } },
    }),
    db.contaReceber.findMany({
      where: { empresaId, excluidaEm: null, status: { not: "CANCELADO" }, renegociadas: { some: {} }, AND: [TEM_ENCARGO_RENEGOCIACAO, faixa("criadoEm")] },
      select: { ...DO_RECEBER, criadoEm: true, renegJuros: true, renegMulta: true, renegDesconto: true },
    }),
    db.categoriaPadrao.findMany({ where: { empresaId }, select: { operacao: true, categoriaId: true } }),
    db.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, tipo: true, grupo: true, ativo: true }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }] }),
  ]);
  const categoria: Record<OperacaoEncargo, string> = categoriasDosEncargos(Object.fromEntries(configuradas.map((c) => [c.operacao, c.categoriaId])), plano);
  const itens: EncargoCompetencia[] = [];
  const rateios = new Map<string, LinhaRateio[]>();
  type Conta = { id: string; numero: string; descricao: string; centroCustoId: string | null; rateios: Parameters<typeof linhasDoRateio>[0] };
  const juntar = (lista: "receber" | "pagar", conta: Conta, nome: string, baixaId: string, dia: string, partes: ParteEncargo[]) => {
    rateios.set(`${lista}:${conta.id}`, linhasDoRateio(conta.rateios));
    for (const p of partes) {
      itens.push({
        baixaId, operacao: p.operacao, valor: p.valor, lista, contaId: conta.id, dia, numero: conta.numero, descricao: conta.descricao, nome,
        categoriaId: categoria[p.operacao], centroCustoId: conta.centroCustoId, rateio: classificacaoDoRateio(conta.rateios),
      });
    }
  };
  const cliente = (c: { cliente: { nome: string; nomeFantasia: string | null } | null }) => nomeDoCliente(c.cliente);
  for (const r of recebimentos) juntar("receber", r.contaReceber, cliente(r.contaReceber), r.id, chaveDiaCivil(r.data), encargosDoRecebimento(r));
  for (const p of pagamentos) juntar("pagar", p.contaPagar, fornecedorDaConta(p.contaPagar).nome, p.id, chaveDiaCivil(p.dataPagamento), encargosDoPagamento(p));
  for (const c of renegociacoes) juntar("receber", c, cliente(c), c.id, chaveDiaBR(c.criadoEm), encargosDaRenegociacao(c));
  return { itens, rateios };
}

export interface CompetenciaDaEmpresa extends Competencia {
  periodo: Periodo;
  filtros: FiltrosCompetencia;
  ordem: OrdemCompetencia;
  dir: "asc" | "desc";
}

export async function competenciaDaEmpresa(empresaId: string, sp: ParamsUrl, agora: Date = new Date(), db: Db = prisma, opts: { semFolha?: boolean } = {}): Promise<CompetenciaDaEmpresa> {
  const periodo = lerPeriodo(sp, agora);
  const faixa = faixaDaColuna(periodo);
  const dias = periodo.dias;
  const anos = { ...(dias?.de && { gte: Number(dias.de.slice(0, 4)) }), ...(dias?.ate && { lte: Number(dias.ate.slice(0, 4)) }) };

  // O saldo renegociado conta na data da renegociação: entram também as contas de outro mês renegociadas no período
  const mudancas = await mudancasDaEmpresa(empresaId, db);
  const renegociadasNoPeriodo = [...mudancas].filter(([, m]) => m.partes.some((x) => noPeriodo(x.dia, dias))).map(([id]) => id);

  const [receber, pagar, encargos] = await Promise.all([
    db.contaReceber.findMany({
      where: {
        // O OR da renegociação e o da data, cada um no seu AND
        empresaId, excluidaEm: null, status: { not: "CANCELADO" }, lancamentoId: null,
        AND: [NAO_E_RENEGOCIACAO, renegociadasNoPeriodo.length ? { OR: [ondeCompetenciaDaReceita(periodo), { id: { in: renegociadasNoPeriodo } }] } : ondeCompetenciaDaReceita(periodo)],
      },
      select: {
        id: true, numero: true, descricao: true, valor: true, status: true, dataCompetencia: true, dataVencimento: true, criadoEm: true,
        parcelaTotal: true, medicaoId: true, orcamentoId: true, contratoId: true, projetoId: true, refAno: true, refMes: true,
        projetoMedicaoId: true, projetoRetencao: true, categoriaId: true, categoria: true, centroCustoId: true,
        cliente: { select: { nome: true, nomeFantasia: true } },
        medicao: { select: { numero: true, avulsa: true } }, orcamento: { select: { codigo: true } }, contrato: { select: { numero: true } },
        projeto: { select: { numero: true } }, projetoMedicao: { select: { numero: true } },
        rateios: SELECT_RATEIO_PARTE,
        parcelas: { where: { excluidaEm: null, status: { not: "CANCELADO" } }, select: { valor: true } },
      },
    }),
    db.contaPagar.findMany({
      where: {
        empresaId,
        // O parcelado entra pela 1ª parcela (o lançamento); as outras não (lib/financeiro/competencia.ts). Com a 1ª
        // cancelada, o lançamento continua pelas parcelas que valem
        AND: [
          { OR: [
            { lancamentoId: null, status: { not: "CANCELADO" } },
            { parcelaNumero: 1, parcelas: { some: { status: { not: "CANCELADO" } } } },
          ] },
          {
            OR: [
              // A faixa é um OR: cada degrau da data vai num AND com ela
              faixa("dataCompetencia"),
              { AND: [{ dataCompetencia: null }, { refAno: { not: null, ...anos }, refMes: { not: null } }] },
              { AND: [{ dataCompetencia: null }, { OR: [{ refAno: null }, { refMes: null }] }, faixa("dataVencimento")] },
              { AND: [{ dataCompetencia: null }, { OR: [{ refAno: null }, { refMes: null }] }, { dataVencimento: null }, faixa("criadoEm")] },
            ],
          },
        ],
      },
      select: {
        id: true, numero: true, descricao: true, valorTotal: true, status: true, dataCompetencia: true, dataVencimento: true, criadoEm: true,
        lancamentoId: true, parcelaNumero: true, parcelaTotal: true, parcelas: { where: { status: { not: "CANCELADO" } }, select: { valorTotal: true, pagamentos: BAIXAS_PAGAR } }, pagamentos: BAIXAS_PAGAR,
        recorrenciaId: true, refAno: true, refMes: true, notaCompraId: true, pedidoCompraId: true, recebimentoCompraId: true, categoriaId: true, centroCustoId: true,
        rateios: SELECT_RATEIO_PARTE,
        ...FORNECEDOR_DA_CONTA,
      },
    }),
    encargosDasBaixas(empresaId, periodo, db),
  ]);

  // As parcelas que valem de cada lançamento parcelado: o Excluir da linha "3x" cancela todas, não só a primeira
  const lancamentos = pagar.filter((d) => d.lancamentoId === d.id && (d.parcelaTotal ?? 0) > 1).map((d) => d.id);
  const parcelasDe = new Map<string, ParcelaDaLinha[]>();
  if (lancamentos.length) {
    const vivas = await db.contaPagar.findMany({
      where: { empresaId, lancamentoId: { in: lancamentos }, status: { not: "CANCELADO" } }, orderBy: { parcelaNumero: "asc" }, select: { id: true, numero: true, lancamentoId: true },
    });
    for (const { lancamentoId, ...x } of vivas) parcelasDe.set(lancamentoId!, [...(parcelasDe.get(lancamentoId!) ?? []), x]);
  }

  const filtros = filtrosCompetenciaDaUrl(sp);
  const ordem = lerOrdem(um(sp.ordenar));
  const dir = um(sp.dir) === "desc" ? "desc" : "asc";
  // O rateio de cada conta (com filtro de categoria ou centro, a linha mostra e soma só a parte filtrada)
  const rateioDe = new Map<string, LinhaRateio[]>(encargos.rateios);
  for (const r of receber) rateioDe.set(`receber:${r.id}`, linhasDoRateio(r.rateios));
  for (const d of pagar) rateioDe.set(`pagar:${d.id}`, linhasDoRateio(d.rateios));
  const c = montarCompetencia({
    receitas: receber.filter((r) => r.status !== "PARCELADO" || r.parcelas.length > 0).map(({ parcelas, rateios, ...r }) => ({
      ...r, rateio: classificacaoDoRateio(rateios), nome: nomeDoCliente(r.cliente),
      origemFrivo: origemComLink({
        ...r, medicaoNumero: r.medicao?.numero, medicaoAvulsa: r.medicao?.avulsa, orcamentoCodigo: r.orcamento?.codigo,
        contratoNumero: r.contrato?.numero, projetoNumero: r.projeto?.numero, projetoMedicaoNumero: r.projetoMedicao?.numero ?? null,
      }),
      valorLancamento: r.status === "PARCELADO" ? somaCentavos(parcelas.map((p) => p.valor)) : null,
    })),
    mudancas,
    // O pagamento com juros ou desconto muda o total da conta: a competência fica com o valor do lançamento
    despesas: pagar.map(({ parcelas, pagamentos, rateios, ...d }) => ({
      ...d, parcelas: parcelasDe.get(d.id), rateio: classificacaoDoRateio(rateios), nome: fornecedorDaConta(d).nome, valorTotal: valorDoLancamentoPagar({ valorTotal: d.valorTotal, pagamentos }),
      valorLancamento: parcelas.length ? somaCentavos(parcelas.map(valorDoLancamentoPagar)) : null,
    })),
    encargos: encargos.itens,
    dias, filtros, ordem, dir, folha: await folhaOculta(empresaId, opts.semFolha, db),
    rateioDaLinha: (l) => rateioDe.get(`${l.lista}:${l.contaId}`),
    parte: (l) => parteFiltrada(l.valor, rateioDe.get(`${l.lista}:${l.contaId}`), filtros, !!l.encargo),
  });
  return { ...c, periodo, filtros, ordem, dir };
}
