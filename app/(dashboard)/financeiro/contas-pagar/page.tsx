import type { Metadata } from "next";
import { empresaDaListaImpressa } from "@/lib/financeiro/lista-impressa-server";
import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { lerPorPartes } from "@/lib/ler-por-partes";
import { pode } from "@/lib/permissoes";
import { fornecedorDaConta } from "@/lib/financeiro/fornecedor";
import { contasDeVeiculo, origemDaContaPagar } from "@/lib/financeiro/extrato-lancamento-server";
import { hrefAnexoPagar } from "@/lib/financeiro/anexos-receber";
import { CAMPO_CARD_PAGAR, CARDS_PERIODO_PAGAR, condCardPeriodoPagar, condPeriodoDosCards } from "@/lib/listas/filtros";
import { periodoTela } from "@/lib/periodo";
import { janela, lerPaginacao, paginaValida } from "@/lib/listagem";
import { hojeDiaCivil } from "@/lib/fuso";
import { ContasPagarView, type ResumoPagar } from "@/components/financeiro/contas-pagar-view";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { numerosDaRepeticao } from "@/lib/financeiro/conta-pagar-recorrencia-server";
import { contaPadraoDaEmpresa } from "@/lib/financeiro/contas-bancarias-server";
import { contasDoFiltro } from "@/lib/listas/filtros";
import { aPagarPorConta, comprasDoPrevisto, consultaNaOrdemPagar, filtroListaPagar, naOrdemDaConsulta, resumoDaFolha, somaDoFiltroPagar } from "@/lib/financeiro/lista-pagar-server";
import { PAGAMENTOS_COM_ENCARGO, valorLancadoPagar } from "@/lib/financeiro/pagamento-pagar";
import { rateioNoValor } from "@/lib/financeiro/rateio";
import { parteDaContaPagar } from "@/lib/financeiro/rateio-parte";
import { situacaoDaUrl } from "@/lib/financeiro/aprovacao-pagamento";
import { exigeAprovacao, situacaoAprovacao, voltarParaAprovacao } from "@/lib/financeiro/aprovacao-pagamento-server";
import { abasContasPagar } from "@/lib/financeiro/abas-contas-pagar";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { podeVerDadosPagamento, type DestinoPagamento } from "@/lib/reembolso/pagamento";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { centrosDaEmpresa } from "@/lib/financeiro/centros-custo-server";

/** Os quadros do que falta pagar: com um deles escolhido, a tela mostra a soma por conta bancária */
const CARDS_EM_ABERTO = ["VENCIDO", "VENCE_HOJE", "A_VENCER"];

export const metadata: Metadata = { title: "Contas a pagar" };

export default async function ContasPagarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  if (!pode(session.user.permissoes, "financeiro", "visualizar", session.user.role)) redirect("/sem-permissao");
  const u = session.user;
  const empresaId = u.empresaId;
  // Atalho para a mesma importação de XML do Estoque (importar exige Estoque › gerenciar)
  const podeImportarNf = pode(u.permissoes, "estoque", "gerenciar", u.role);

  const agora = new Date();
  const hoje = hojeDiaCivil(agora); // vencimento é dia civil: vencida só depois do dia de Brasília

  // Período (padrão da casa) pelo VENCIMENTO: mês com ‹ ›, intervalo ou todo o período — na URL.
  // O filtro roda no BANCO e a lista é paginada (UX-4).
  // P8: o filtro e a ordem num lugar só (a mesma do Exportar e da Relação). A origem "Despesa de veículo" busca antes os
  // ids das contas (o documento do veículo não tem FK na conta)
  // Aprovar pagamento: antes de ler, a aprovada que mudou por outro caminho volta a aguardar (sem a exigência, nada roda)
  const exige = await exigeAprovacao(empresaId);
  if (exige) await voltarParaAprovacao(empresaId);
  const aprovacao = exige ? situacaoDaUrl(sp.aprovacao) : null;
  const filtro = await filtroListaPagar(empresaId, sp, agora, semFolhaPara(u));
  const { periodo, where, ordem, parte } = filtro;
  const { pagina: paginaPedida, porPagina } = lerPaginacao(sp);

  // Cards do período: só o período (busca e filtros do painel mexem só na lista). Abertos pelo
  // saldo restante, "Pagos" pelo valor pago (o pagamento parcial também), "Total" pelo valor das contas (CAMPO_CARD_PAGAR).
  const noPeriodo = condPeriodoDosCards(periodo, sp, "pagar");
  const soma = (card: (typeof CARDS_PERIODO_PAGAR)[number]) =>
    prisma.contaPagar.aggregate({
      where: { empresaId, AND: [...noPeriodo, condCardPeriodoPagar(card, agora) ?? {}] as object[] },
      _sum: { [CAMPO_CARD_PAGAR[card]]: true }, _count: true,
    });

  // FIN-23: marcar as vencidas não segura mais a leitura (ia antes, em fila): a lista e os cards já tratam a
  // PENDENTE de vencimento passado como vencida (condCardPeriodoPagar, statusVisualPagar). Só o filtro de status
  // "Vencido"/"Em aberto" lê o status gravado: com ele, a marca vem antes, como era.
  const marcarVencidas = () => prisma.contaPagar.updateMany({
    where: { empresaId, status: "PENDENTE", dataVencimento: { lt: hoje } },
    data: { status: "VENCIDO" },
  });
  const statusGravado = sp.status === "VENCIDO" || sp.status === "PENDENTE";
  if (statusGravado) await marcarVencidas();
  const [[, total, somaFiltrada, aggCards, categorias, fornecedores, centros, contaPadraoId, contasBancarias, empresaImpressao], [folha, compras, porConta, desligados, aguardando]] = await Promise.all([Promise.all([
    statusGravado ? null : marcarVencidas(),
    prisma.contaPagar.count({ where }),
    // O total e o que falta pagar no filtro (com categoria ou centro, só a parte filtrada da conta com rateio)
    somaDoFiltroPagar(filtro),
    Promise.all(CARDS_PERIODO_PAGAR.map(soma)),
    // Todas (ativas e inativas): cor/nome das contas que já usam uma categoria inativa não somem
    prisma.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, cor: true, ativo: true, tipo: true, grupo: true, grupoId: true, codigo: true }, orderBy: { nome: "asc" } }),
    prisma.fornecedor.findMany({ where: { empresaId }, select: { id: true, nome: true, ativo: true }, orderBy: { nome: "asc" } }),
    centrosDaEmpresa(empresaId),
    contaPadraoDaEmpresa(empresaId),
    // A Conta da barra (P6): o cadastro de contas bancárias, as ativas primeiro (as inativas continuam filtráveis)
    prisma.contaBancaria.findMany({ where: { empresaId }, select: { id: true, nome: true, ativo: true }, orderBy: [{ ativo: "desc" }, { nome: "asc" }] }),
    empresaDaListaImpressa(empresaId),
  ]), Promise.all([
    resumoDaFolha(filtro), comprasDoPrevisto(empresaId, sp),
    CARDS_EM_ABERTO.includes(sp.card ?? "") ? aPagarPorConta(empresaId, sp, agora, semFolhaPara(u)) : [],
    modulosDesligados(empresaId),
    exige ? filtroListaPagar(empresaId, { periodo: "todos", aprovacao: "AGUARDANDO" }, agora, semFolhaPara(u)).then((f) => prisma.contaPagar.count({ where: { AND: [{ empresaId }, f.where] } })) : 0,
  ])]);
  const vePagamento = podeVerDadosPagamento(u.permissoes, u.role, desligados);
  const pagina = paginaValida(paginaPedida, porPagina, total);
  // Ordem (P6: as colunas ordenáveis): a página na ordem da tela (lib/financeiro/lista-pagar-server)
  const consulta = total ? await consultaNaOrdemPagar(filtro, janela(pagina, porPagina), agora) : null;
  const doBanco = consulta
    // A página e o que cada linha mostra saem juntos (lib/ler-por-partes), não uma relação depois da outra
    ? await lerPorPartes({
        where: consulta.where, orderBy: consulta.orderBy, skip: consulta.skip, take: consulta.take,
        include: {
          contaBancaria: { select: { nome: true } }, pagamentos: PAGAMENTOS_COM_ENCARGO,
          projeto: { select: { numero: true } },
          pedidoCompra: { select: { numero: true } }, notaCompra: { select: { id: true, numero: true } },
          centroCusto: { select: { id: true, nome: true, ativo: true } },
          fornecedorCadastro: { select: { id: true, nome: true, documento: true, ativo: true } },
          // O clipe da linha (o arquivo não vem) e a coluna Origem do lançamento
          anexos: { select: { id: true, nome: true }, orderBy: { criadoEm: "asc" } },
          despesaCampo: { select: { id: true } }, _count: { select: { despesasReembolso: true, fechamentoLinhas: true } },
          // Rateio (P3): as categorias da conta, com nome e cor, e os centros de cada linha
          rateios: {
            orderBy: [{ ordem: "asc" }, { id: "asc" }],
            select: {
              categoriaId: true, valor: true, percentual: true, categoria: { select: { nome: true, cor: true } },
              centros: { orderBy: { id: "asc" }, select: { centroCustoId: true, valor: true, percentual: true, centroCusto: { select: { nome: true } } } },
            },
          },
        },
      } satisfies Prisma.ContaPagarFindManyArgs, (a) => prisma.contaPagar.findMany(a), 4)
    : [];
  const contas = naOrdemDaConsulta(doBanco, consulta?.ids ?? null);

  // O "5/12" da repetição (P4), como o das parcelas
  const [repeticao, deVeiculo] = await Promise.all([numerosDaRepeticao(empresaId, contas), contasDeVeiculo(empresaId, contas.map((c) => c.id))]);

  const resumo = Object.fromEntries(CARDS_PERIODO_PAGAR.map((k, i) => {
    const a = aggCards[i] as { _sum?: Record<string, unknown>; _count: number };
    return [k, { v: Number(a._sum?.[CAMPO_CARD_PAGAR[k]] ?? 0), q: a._count }];
  })) as ResumoPagar;

  return (
    <ContasPagarView
      // A aba Aguardando aprovação guarda os filtros dela à parte
      key={aprovacao ? "aprovacao" : "contas"}
      exigeAprovacao={exige}
      empresaImpressao={empresaImpressao}
      contas={contas.map((c) => ({
        id: c.id, numero: c.numero, descricao: c.descricao,
        valorTotal: Number(c.valorTotal), valorLancado: valorLancadoPagar(c), valorPago: Number(c.valorPago), saldoRestante: Number(c.saldoRestante),
        parte: parteDaContaPagar(c, c.rateios, parte),
        dataVencimento: c.dataVencimento ? new Date(c.dataVencimento).toISOString() : null, status: c.status,
        categoriaId: c.categoriaId ?? null, categoria: null,
        centroCusto: c.centroCusto ?? null,
        fornecedor: fornecedorDaConta(c),
        temBoleto: !!c.linhaDigitavel,
        // O que copiar para pagar, só enquanto falta pagar
        ...(Number(c.saldoRestante) > 0 && c.status !== "CANCELADO" && { linhaDigitavel: c.linhaDigitavel, pix: vePagamento ? (c.pagamentoDestino as DestinoPagamento | null)?.pix?.chave ?? null : null }),
        notaCompra: c.notaCompra ?? null, pedidoCompra: c.pedidoCompra ?? null,
        recorrenciaId: c.recorrenciaId ?? null, refAno: c.refAno ?? null, refMes: c.refMes ?? null,
        valorEstimado: c.valorEstimado,
        contaBancariaId: c.contaBancariaId ?? null,
        // P6: as colunas novas (Pagamento, Forma, Competência, Conta, Obra, Previsão)
        dataPagamento: c.dataPagamento ? c.dataPagamento.toISOString() : null,
        previsaoPagamento: c.previsaoPagamento ? c.previsaoPagamento.toISOString() : null,
        formaPagamento: c.formaPagamento ?? null,
        codigoReferencia: c.codigoReferencia ?? null, origem: origemDaContaPagar(c, deVeiculo.has(c.id)),
        anexos: c.anexos.map((a) => ({ nome: a.nome, href: hrefAnexoPagar(c.id, a.id) })),
        dataCompetencia: c.dataCompetencia ? c.dataCompetencia.toISOString() : null,
        contaBancariaNome: c.contaBancaria?.nome ?? null,
        projetoId: c.projetoId ?? null, projetoNumero: c.projeto?.numero ?? null,
        // P7: o agendado (o selo "Agendado" na situação e as ações do lote)
        agendadoEm: c.agendadoEm ? c.agendadoEm.toISOString() : null,
        ...(exige && { situacaoAprovacao: situacaoAprovacao(true, c), lancadaPorMim: c.criadoPorId === u.id }),
        // Parcela, duplicata ou ocorrência da repetição: o mesmo "N/M" no resumo
        parcelaNumero: c.parcelaNumero ?? repeticao.get(c.id)?.numero ?? null,
        ehParcela: !!c.lancamentoId && !!c.parcelaNumero,
        parcelaTotal: c.parcelaNumero ? c.parcelaTotal ?? null : repeticao.get(c.id)?.total ?? null,
        rateio: c.rateios.length ? rateioNoValor(c.rateios.map((r) => ({
          categoriaId: r.categoriaId, valor: Number(r.valor), percentual: Number(r.percentual), categoriaNome: r.categoria.nome, categoriaCor: r.categoria.cor,
          centros: r.centros.map((x) => ({ centroCustoId: x.centroCustoId, valor: Number(x.valor), percentual: Number(x.percentual), nome: x.centroCusto.nome })),
        })), Number(c.valorTotal)) : null,
      }))}
      resumo={resumo}
      periodo={periodoTela(periodo)}
      filtros={{
        fornecedor: sp.fornecedor ?? "", card: sp.card ?? "", status: sp.status ?? "", fornecedorId: sp.fornecedorId ?? "",
        categoria: sp.categoria ?? "", centro: sp.centro ?? "", origem: sp.origem === "RECORRENTE" ? "REPETICAO" : sp.origem ?? "", cancelados: sp.cancelados ?? "",
        // P6: a Conta da barra, os Mais filtros do Conta Azul e a ordem das colunas
        contas: sp.contas ?? "", forma: sp.forma ?? "", lancDe: sp.lancDe ?? "", lancAte: sp.lancAte ?? "", prevDe: sp.prevDe ?? "", prevAte: sp.prevAte ?? "", previsto: sp.previsto === "1" ? "1" : "",
        pagDe: sp.pagDe ?? "", pagAte: sp.pagAte ?? "", recorrencia: sp.recorrencia ?? "", boleto: sp.boleto ?? "", agendado: sp.agendado ?? "", aprovacao: aprovacao ?? "", valorMin: sp.valorMin ?? "", valorMax: sp.valorMax ?? "",
        cadDe: sp.cadDe ?? "", cadAte: sp.cadAte ?? "",
        ordem: ordem.chave, dir: ordem.dir,
        // PR C: a conta aberta no painel (?conta=; um link direto ou a página antiga da conta abrem por aqui)
        conta: sp.conta ?? "",
      }}
      contasBancarias={contasBancarias} contasEscolhidas={contasDoFiltro(sp.contas)}
      categorias={categorias} centros={centros} fornecedores={fornecedores}
      total={total} pagina={pagina} porPagina={porPagina}
      folha={folha} compras={compras} porConta={porConta}
      totalFiltrado={(Math.round(somaFiltrada.total * 100) + Math.round((folha?.total ?? 0) * 100) + Math.round((compras?.total ?? 0) * 100)) / 100}
      totalAberto={(Math.round(somaFiltrada.aberto * 100) + Math.round((folha?.aberto ?? 0) * 100) + Math.round((compras?.total ?? 0) * 100)) / 100}
      podeImportarNf={podeImportarNf}
      contaPadraoId={contaPadraoId}
      abas={abasContasPagar(u.permissoes, u.role, exige ? { aguardando, aberta: aprovacao === "AGUARDANDO" } : null)}
    />
  );
}
