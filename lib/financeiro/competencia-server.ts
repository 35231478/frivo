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
import { faixaDaColuna, FORNECEDOR_DA_CONTA, type Db } from "@/lib/financeiro/movimentos-server";
import { cardCompetencia, lerOrdem, montarCompetencia, type Competencia, type FiltrosCompetencia, type OrdemCompetencia } from "@/lib/financeiro/competencia";
import { folhaOculta } from "@/lib/financeiro/sigilo-folha-server";
import { nomeDoCliente } from "@/lib/financeiro/sem-cliente";

const somaCentavos = (valores: readonly unknown[]) => valores.reduce<number>((t, v) => t + Math.round(Number(v) * 100), 0) / 100;

export const filtrosCompetenciaDaUrl = (sp: ParamsUrl): FiltrosCompetencia => ({
  busca: um(sp.q), categoria: um(sp.categoria), centro: um(sp.centro), pessoa: um(sp.pessoa), origem: um(sp.origem),
  card: cardCompetencia(um(sp.card)),
});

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

  const [receber, pagar] = await Promise.all([
    db.contaReceber.findMany({
      where: {
        // O OR da renegociação e o da data, cada um no seu AND
        empresaId, excluidaEm: null, status: { not: "CANCELADO" }, lancamentoId: null,
        AND: [NAO_E_RENEGOCIACAO, { OR: [
          faixa("dataCompetencia"),
          { AND: [{ dataCompetencia: null }, faixa("dataVencimento")] },
          { AND: [{ dataCompetencia: null }, { dataVencimento: null }, faixa("criadoEm")] },
        ] }],
      },
      select: {
        id: true, numero: true, descricao: true, valor: true, status: true, dataCompetencia: true, dataVencimento: true, criadoEm: true,
        parcelaTotal: true, medicaoId: true, orcamentoId: true, contratoId: true, projetoId: true, refAno: true, refMes: true,
        projetoMedicaoId: true, projetoRetencao: true, categoriaId: true, categoria: true, centroCustoId: true,
        cliente: { select: { nome: true, nomeFantasia: true } },
        medicao: { select: { numero: true, avulsa: true } }, orcamento: { select: { codigo: true } }, contrato: { select: { numero: true } },
        projeto: { select: { numero: true } }, projetoMedicao: { select: { numero: true } },
        rateios: { select: { categoriaId: true, centros: { select: { centroCustoId: true } } } },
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
        lancamentoId: true, parcelaTotal: true, parcelas: { where: { status: { not: "CANCELADO" } }, select: { valorTotal: true } },
        recorrenciaId: true, refAno: true, refMes: true, notaCompraId: true, pedidoCompraId: true, categoriaId: true, centroCustoId: true,
        rateios: { select: { categoriaId: true, centros: { select: { centroCustoId: true } } } },
        ...FORNECEDOR_DA_CONTA,
      },
    }),
  ]);

  const filtros = filtrosCompetenciaDaUrl(sp);
  const ordem = lerOrdem(um(sp.ordenar));
  const dir = um(sp.dir) === "desc" ? "desc" : "asc";
  const c = montarCompetencia({
    receitas: receber.filter((r) => r.status !== "PARCELADO" || r.parcelas.length > 0).map(({ parcelas, rateios, ...r }) => ({
      ...r, rateio: classificacaoDoRateio(rateios), nome: nomeDoCliente(r.cliente),
      origemFrivo: origemComLink({
        ...r, medicaoNumero: r.medicao?.numero, medicaoAvulsa: r.medicao?.avulsa, orcamentoCodigo: r.orcamento?.codigo,
        contratoNumero: r.contrato?.numero, projetoNumero: r.projeto?.numero, projetoMedicaoNumero: r.projetoMedicao?.numero ?? null,
      }),
      valorLancamento: r.status === "PARCELADO" ? somaCentavos(parcelas.map((p) => p.valor)) : null,
    })),
    despesas: pagar.map(({ parcelas, rateios, ...d }) => ({
      ...d, rateio: classificacaoDoRateio(rateios), nome: fornecedorDaConta(d).nome,
      valorLancamento: parcelas.length ? somaCentavos(parcelas.map((p) => p.valorTotal)) : null,
    })),
    dias, filtros, ordem, dir, folha: await folhaOculta(empresaId, opts.semFolha, db),
  });
  return { ...c, periodo, filtros, ordem, dir };
}
