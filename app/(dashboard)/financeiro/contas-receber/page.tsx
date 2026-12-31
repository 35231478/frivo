import { pedidoNaTela } from "@/lib/financeiro/boleto-pedido";
import { origemDaContaReceber } from "@/lib/financeiro/extrato-lancamento-server";
import { hrefAnexoReceber } from "@/lib/financeiro/anexos-receber";
import type { Metadata } from "next";
import { empresaDaListaImpressa } from "@/lib/financeiro/lista-impressa-server";
import { contaSugeridaNaBaixa } from "@/lib/financeiro/conta-padrao";
import { adaptadorItau } from "@/lib/bancos/itau";
import { pode } from "@/lib/permissoes";
import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { lerPorPartes } from "@/lib/ler-por-partes";
import { chaveDiaCivil, chaveHojeBR } from "@/lib/fuso";
import { feriadosDaEmpresa } from "@/lib/atendimento/prazo-server";
import { cobradaPorBoleto, textoSemJuros } from "@/lib/financeiro/dia-util-cobranca";
import { marcarContasReceberVencidas } from "@/lib/financeiro-server";
import { CAMPO_CARD_RECEBER, CARD_SO_COBRANCAS, CARDS_PERIODO_RECEBER, condCardPeriodoReceber, condPeriodoDosCards, valorCardRecebidos, valorCardTotal } from "@/lib/listas/filtros";
import { saldoDoAgregado } from "@/lib/financeiro/parcelas-server";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { periodoTela } from "@/lib/periodo";
import { janela, lerPaginacao, paginaValida } from "@/lib/listagem";
import { ContasReceberView, type ContaView, type ResumoReceber } from "@/components/financeiro/contas-receber-view";
import { exigirModuloNaPagina } from "@/lib/modulos/pagina";
import { contarProximasEmAberto } from "@/lib/financeiro/recorrencia-receber-server";
import { serieDoContrato } from "@/lib/financeiro/serie";
import { emailDaEmpresaPronto } from "@/lib/financeiro/cobranca-email-server";
import { contasDoFiltro } from "@/lib/listas/filtros";
import { consultaNaOrdemReceber, filtroListaReceber, naOrdemDaConsulta, somaDoFiltroReceber } from "@/lib/financeiro/lista-receber-server";
import { parteDaContaReceber } from "@/lib/financeiro/rateio-parte";
import { nomeDoCliente } from "@/lib/financeiro/sem-cliente";
import { centrosDaEmpresa } from "@/lib/financeiro/centros-custo-server";

export const metadata: Metadata = { title: "Contas a receber" };

export default async function ContasReceberPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const session = await exigirModuloNaPagina("financeiro");
  if (!pode(session.user.permissoes, "financeiro", "contasReceber", session.user.role)) redirect("/sem-permissao");
  const empresaId = session.user.empresaId;

  const agora = new Date();
  // Período (padrão da casa) pelo VENCIMENTO: mês com ‹ ›, intervalo ou todo o período — na URL.
  // UX-4 (E4): o filtro roda no BANCO — nada some por corte de fatia. PR 8: o filtro e a ordem são os mesmos da planilha
  // e da Relação de contas a receber (lib/financeiro/lista-receber-server)
  const { periodo, where, ordem, parte } = await filtroListaReceber(empresaId, sp, agora);
  const { pagina: paginaPedida, porPagina } = lerPaginacao(sp);

  // Cards do período: só o período (os outros filtros não mexem nos cards)
  const noPeriodo = condPeriodoDosCards(periodo, sp, "receber");
  const whereCard = (card: string) => ({ empresaId, excluidaEm: null, AND: [CARD_SO_COBRANCAS, ...noPeriodo, condCardPeriodoReceber(card, agora) ?? {}] as object[] });
  const soma = (card: string) =>
    prisma.contaReceber.aggregate({
      where: whereCard(card),
      _sum: { valor: true, valorRecebido: true, valorPerda: true }, _count: true,
    });

  // FIN-23: marcar as vencidas não segura mais a leitura (ia antes, em fila). A lista, os cards e os filtros já
  // tratam a A_RECEBER de vencimento passado como vencida (condStatusVisualReceber, statusVisualReceber); a marca
  // no banco é para as outras telas. PREVISTO não vira ATRASADO (C6/F5): regra única em marcarContasReceberVencidas.
  const [, total, somaFiltrada, aggCards, clientes, categorias, integracao, empresa, centros, contaPadraoId, contasBancarias, recebidas, doTotal, emailAtivo, feriados, empresaImpressao] = await Promise.all([
    marcarContasReceberVencidas(empresaId),
    prisma.contaReceber.count({ where }),
    // O total e o que falta receber no filtro (com categoria ou centro, só a parte filtrada da conta com rateio)
    somaDoFiltroReceber({ where, parte }),
    Promise.all(CARDS_PERIODO_RECEBER.map(soma)),
    // FIN-23: o filtro oferece os clientes que têm conta a receber (não todos os clientes ativos); a troca de
    // cliente na edição pesquisa no cadastro (ClienteCombobox)
    prisma.cliente.findMany({ where: { empresaId, contasReceber: { some: { excluidaEm: null } } }, select: { id: true, nome: true, nomeFantasia: true }, orderBy: { nome: "asc" } }),
    // Todas (ativas e inativas): a cor das contas antigas não some e a edição mostra a categoria atual;
    // o SeletorCadastro só oferece as ativas para nova escolha
    prisma.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, cor: true, ativo: true, tipo: true, grupo: true, grupoId: true, codigo: true }, orderBy: { nome: "asc" } }),
    prisma.integracaoInter.findUnique({ where: { empresaId }, select: { ativo: true } }),
    // Quem cobra e a chave PIX, na mensagem de cobrança pelo WhatsApp
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true, nomeFantasia: true, pixChave: true } }),
    // O filtro por centro de custo (acha a conta pelo centro dela ou de qualquer linha do rateio)
    centrosDaEmpresa(empresaId),
    // A conta que vem marcada ao informar o recebimento quando a conta não tem uma (pergunta 7)
    contaSugeridaNaBaixa(empresaId),
    // A Conta da barra (PR 6): o cadastro de contas bancárias, as ativas primeiro (as inativas continuam filtráveis)
    prisma.contaBancaria.findMany({ where: { empresaId }, select: { id: true, nome: true, ativo: true }, orderBy: [{ ativo: "desc" }, { nome: "asc" }] }),
    // O valor do card "Recebidos": as recebidas e a parte que já entrou das outras
    prisma.contaReceber.groupBy({ by: ["status"], where: whereCard("RECEBIDO"), _sum: { valor: true, valorRecebido: true } }),
    // O do "Total": as contas pelo valor e, da renegociada, só o que já tinha entrado
    prisma.contaReceber.groupBy({ by: ["status"], where: whereCard("TOTAL"), _sum: { valor: true, valorRecebido: true } }),
    // O "Enviar" da cobrança por e-mail (prova 22/12): só com o e-mail da empresa configurado
    emailDaEmpresaPronto(empresaId),
    feriadosDaEmpresa(prisma, empresaId),
    empresaDaListaImpressa(empresaId),
  ]);

  const pagina = paginaValida(paginaPedida, porPagina, total);
  // Ordem (PR 6: todas as colunas ordenáveis). As do banco vão no orderBy; "A receber", "Situação" e "Forma" só a regra
  // sabe calcular: ordena os ids do filtro inteiro (poucos campos) e busca a página por eles
  const consulta = total ? await consultaNaOrdemReceber({ where, ordem, parte }, janela(pagina, porPagina), agora) : null;
  // O período sem nenhuma conta diz quantas há fora dele (a 1ª conta da empresa nova vence no mês seguinte)
  const noutroPeriodo = total || periodo.tipo === "todos" ? 0
    : await prisma.contaReceber.count({ where: (await filtroListaReceber(empresaId, { ...sp, mes: undefined, de: undefined, ate: undefined, periodo: "todos" }, agora)).where });
  const doBanco = consulta
    // A página e o que cada linha mostra saem juntos (lib/ler-por-partes): em fila eram de seis a quinze idas ao banco
    ? await lerPorPartes({
        where: consulta.where, orderBy: consulta.orderBy, skip: consulta.skip, take: consulta.take,
        include: {
          cliente: {
            select: {
              id: true, nome: true, nomeFantasia: true, cpfCnpj: true,
              email: true, telefone: true, celular: true, whatsappFaturamento: true, emailsFaturamento: true,
            },
          },
          medicao: { select: { numero: true, avulsa: true, status: true } },
          orcamento: { select: { codigo: true } },
          // Número da parcela (18/12): a vigência do contrato dá o "7/12" da cobrança da competência
          contrato: { select: { numero: true, dataInicio: true, dataFim: true, periodicidade: true, intervaloMeses: true } },
          projeto: { select: { numero: true } },
          projetoMedicao: { select: { numero: true } },
          notasFiscais: { select: { status: true, numero: true } },
          // O clipe da linha: o anexo da conta (o arquivo não vem)
          anexos: { select: { id: true, nome: true }, orderBy: { criadoEm: "asc" } },
          // Rateio (PR 3): as categorias da conta, com nome e cor, e os centros de cada linha
          rateios: {
            orderBy: [{ ordem: "asc" }, { id: "asc" }],
            select: {
              categoriaId: true, valor: true, percentual: true, categoria: { select: { nome: true, cor: true } },
              centros: { orderBy: { id: "asc" }, select: { centroCustoId: true, valor: true, percentual: true, centroCusto: { select: { nome: true } } } },
            },
          },
          // Renegociação: de onde veio (esta é a conta nova) e para onde foi (esta é a original)
          renegociadaEm: { select: { numero: true } },
          _count: { select: { renegociadas: true } },
          // Repetir lançamento (PR 4): o total do "5/12" é o número de ocorrências da regra
          recorrencia: { select: { ocorrencias: true } },
          // Ações em lote (PR 7): o "Definir como em aberto" confere a origem dos recebimentos que ainda valem
          recebimentos: { where: { estornadoEm: null }, select: { origem: true } },
          // Parcela: a origem e as notas são as do lançamento (a conta que foi dividida)
          lancamento: {
            select: {
              numero: true, medicaoId: true, orcamentoId: true, contratoId: true, _count: { select: { renegociadas: true } },
              projetoId: true, projetoMedicaoId: true, projetoRetencao: true, projeto: { select: { numero: true } }, projetoMedicao: { select: { numero: true } },
              medicao: { select: { numero: true, avulsa: true, status: true } }, orcamento: { select: { codigo: true } }, contrato: { select: { numero: true } },
              notasFiscais: { select: { status: true, numero: true } },
            },
          },
        },
      } satisfies Prisma.ContaReceberFindManyArgs, (a) => prisma.contaReceber.findMany(a), 4)
    : [];
  const contas = naOrdemDaConsulta(doBanco, consulta?.ids ?? null);

  // Ocorrência da repetição: quantas seguintes ainda estão em aberto (Editar e Cancelar perguntam o alcance)
  const proximas = await contarProximasEmAberto(prisma, empresaId, contas);

  const resumo = Object.fromEntries(CARDS_PERIODO_RECEBER.map((k, i) => [
    k, {
      v: CAMPO_CARD_RECEBER[k] === "recebido" ? valorCardRecebidos(recebidas)
        : CAMPO_CARD_RECEBER[k] === "total" ? valorCardTotal(doTotal)
        : CAMPO_CARD_RECEBER[k] === "saldo" ? saldoDoAgregado(aggCards[i])
        : CAMPO_CARD_RECEBER[k] === "valorPerda" ? Number(aggCards[i]._sum?.valorPerda ?? 0) : 0,
      q: aggCards[i]._count,
    },
  ])) as ResumoReceber;

  const hojeBR = chaveHojeBR();
  const view: ContaView[] = contas.map((c) => {
    // Parcela: origem/notas do lançamento
    const o = c.lancamento ?? c;
    return {
    id: c.id, numero: c.numero, descricao: c.descricao, categoriaId: c.categoriaId, categoria: c.categoria, valor: Number(c.valor),
    valorRecebido: Number(c.valorRecebido),
    parte: parteDaContaReceber(c, c.rateios, parte),
    valorPerda: c.valorPerda == null ? null : Number(c.valorPerda),
    renegociacao: c._count.renegociadas > 0 || (c.lancamento?._count.renegociadas ?? 0) > 0,
    renegociadaEmNumero: c.renegociadaEm?.numero ?? null,
    lancamentoId: c.lancamentoId, lancamentoNumero: c.lancamento?.numero ?? null, parcelaNumero: c.parcelaNumero, parcelaTotal: c.parcelaTotal,
    recorrenciaId: c.recorrenciaId, recorrenciaNumero: c.recorrenciaNumero, recorrenciaTotal: c.recorrencia?.ocorrencias ?? null,
    recorrenciaProximas: proximas.get(c.id) ?? 0,
    ...serieDoContrato(c),
    dataVencimento: c.dataVencimento ? c.dataVencimento.toISOString() : null,
    dataRecebimento: c.dataRecebimento ? c.dataRecebimento.toISOString() : null,
    status: c.status, banco: c.banco, formaPagamento: c.formaPagamento,
    clienteId: c.cliente?.id ?? "",
    clienteNome: nomeDoCliente(c.cliente),
    clienteCnpj: c.clienteCnpj ?? c.cliente?.cpfCnpj ?? null,
    whatsapp: c.cliente?.whatsappFaturamento ?? c.cliente?.celular ?? c.cliente?.telefone ?? null,
    email: c.cliente?.emailsFaturamento?.[0] ?? c.cliente?.email ?? null,
    notificacaoEnviadaEm: c.notificacaoEnviadaEm ? c.notificacaoEnviadaEm.toISOString() : null,
    boletoStatus: c.boletoStatus, pedidoBoleto: pedidoNaTela(c),
    descontoAntecipado: c.descontoAntecipado == null ? null : Number(c.descontoAntecipado),
    boletoEmitidoEm: c.boletoEmitidoEm ? c.boletoEmitidoEm.toISOString() : null,
    boletoVencimento: c.boletoVencimento ? c.boletoVencimento.toISOString() : null,
    semJuros: c.dataVencimento ? textoSemJuros(chaveDiaCivil(c.dataVencimento), hojeBR, cobradaPorBoleto(c), feriados) : null,
    boletoLinhaDigitavel: c.boletoLinhaDigitavel,
    boletoCodigoBarras: c.boletoCodigoBarras,
    boletoPixCopiaECola: c.boletoPixCopiaECola,
    boletoBanco: c.boletoBanco,
    observacao: c.observacao, centroCustoId: c.centroCustoId, contaBancariaId: c.contaBancariaId,
    contaBancariaInativa: contasBancarias.some((b) => b.id === c.contaBancariaId && !b.ativo),
    dataCompetencia: c.dataCompetencia ? c.dataCompetencia.toISOString() : null, codigoReferencia: c.codigoReferencia, nsu: c.nsu,
    previsaoRecebimento: c.previsaoRecebimento ? c.previsaoRecebimento.toISOString() : null,
    medicaoId: o.medicaoId, orcamentoId: o.orcamentoId, contratoId: o.contratoId, projetoId: o.projetoId ?? c.projetoId, projetoNumero: o.projeto?.numero ?? c.projeto?.numero ?? null,
    // O-4 (PR C): a conta da medição da obra (ou da liberação da retenção) — também na parcela, pelo lançamento
    projetoMedicaoId: o.projetoMedicaoId, projetoMedicaoNumero: o.projetoMedicao?.numero ?? null, projetoRetencao: o.projetoRetencao,
    // A fatura desta conta espera o pedido do cliente (lib/pedido-cliente): a etiqueta na linha
    aguardandoPedido: o.medicao?.status === "AGUARDANDO_PC",
    medicaoNumero: o.medicao?.numero ?? null, medicaoAvulsa: o.medicao?.avulsa ?? false, orcamentoCodigo: o.orcamento?.codigo ?? null, contratoNumero: o.contrato?.numero ?? null,
    notas: o.notasFiscais,
    origemFiltro: origemDaContaReceber(c),
    anexos: c.anexos.map((a) => ({ nome: a.nome, href: hrefAnexoReceber(c.id, a.id) })),
    rateio: c.rateios.length ? c.rateios.map((r) => ({
      categoriaId: r.categoriaId, valor: Number(r.valor), percentual: Number(r.percentual), categoriaNome: r.categoria.nome, categoriaCor: r.categoria.cor,
      centros: r.centros.map((x) => ({ centroCustoId: x.centroCustoId, valor: Number(x.valor), percentual: Number(x.percentual), nome: x.centroCusto.nome })),
    })) : null,
    recebimentos: c.recebimentos.map((r) => ({ origem: r.origem })),
    };
  });

  return (
    <ContasReceberView
      empresaImpressao={empresaImpressao}
      contas={view}
      clientes={clientes.map((c) => ({ id: c.id, nome: nomeExibido(c) }))}
      categorias={categorias}
      centros={centros}
      contasBancarias={contasBancarias}
      interAtivo={!!integracao?.ativo || await adaptadorItau.ativo(empresaId)}
      remetente={empresa ? { empresa: nomeExibido(empresa), pix: empresa.pixChave, emailAtivo } : undefined}
      contaPadraoId={contaPadraoId}
      resumo={resumo}
      total={total}
      noutroPeriodo={noutroPeriodo}
      totalFiltrado={somaFiltrada.total}
      abertoFiltrado={somaFiltrada.aberto}
      pagina={pagina}
      porPagina={porPagina}
      periodo={periodoTela(periodo)}
      filtros={{
        q: sp.q ?? "", card: sp.card === "A_RECEBER" ? "A_VENCER" : sp.card ?? "", clienteId: sp.clienteId ?? "", categoria: sp.categoria ?? "", centro: sp.centro ?? "",
        forma: sp.forma ?? "", valorMin: sp.valorMin ?? "", valorMax: sp.valorMax ?? "",
        vencDe: sp.vencDe ?? "", vencAte: sp.vencAte ?? "", status: sp.status ?? "", conta: sp.conta ?? "", cancelados: sp.cancelados ?? "",
        aviso: sp.aviso ?? "", boleto: sp.boleto ?? "",
        // PR 6: a Conta da barra, a origem, a data do lançamento, a previsão e a ordem das colunas
        contas: sp.contas ?? "", origem: sp.origem ?? "", fatura: sp.fatura ?? "", lancDe: sp.lancDe ?? "", lancAte: sp.lancAte ?? "", prevDe: sp.prevDe ?? "", prevAte: sp.prevAte ?? "", previsto: sp.previsto === "1" ? "1" : "",
        recDe: sp.recDe ?? "", recAte: sp.recAte ?? "", recorrencia: sp.recorrencia ?? "", cadDe: sp.cadDe ?? "", cadAte: sp.cadAte ?? "",
        ordem: ordem.chave, dir: ordem.dir,
      }}
      contasEscolhidas={contasDoFiltro(sp.contas)}
    />
  );
}
