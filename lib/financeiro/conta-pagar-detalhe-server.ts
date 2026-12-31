/**
 * "Detalhes da despesa" (docs/financeiro/detalhe-do-lancamento.md, PR C): o que o painel do Contas a pagar mostra,
 * lido de uma vez (GET /api/contas-pagar/[id]/detalhe). O mesmo desenho do receber; aqui ficam só os dados da despesa:
 * fornecedor (ou colaborador do reembolso), classificação, boleto, parcelas, pagamentos e a linha do tempo.
 *
 * A linha do tempo junta o que o pagar já grava: os eventos (conta_pagar_eventos: editada, cancelada), a criação,
 * o agendamento, cada pagamento e cada estorno. Nada novo é gravado para isto.
 */
import { SEM_DESPESA_EXCLUIDA } from "@/lib/financeiro/despesa-excluida";
import { prisma } from "@/lib/prisma";
import { baixaConciliadaDaConta } from "@/lib/financeiro/conciliacao-guarda";
import type { SituacaoAprovacao } from "@/lib/financeiro/aprovacao-pagamento";
import { exigeAprovacao, situacaoAprovacao } from "@/lib/financeiro/aprovacao-pagamento-server";
import { fornecedorDaConta } from "@/lib/financeiro/fornecedor";
import { anexosDoDetalhePagar } from "@/lib/financeiro/anexos-pagar-server";
import { numerosDaRepeticao } from "@/lib/financeiro/conta-pagar-recorrencia-server";
import { textoFrequencia, rotuloCompetencia } from "@/lib/financeiro/conta-pagar-recorrencia";
import { motivoNaoEditarContaPagar } from "@/lib/cadastros/regras-arquivar";
import { contaSugeridaNaBaixa } from "@/lib/financeiro/conta-padrao";
import { podeVerDadosPagamento, resumoDestino, type DestinoPagamento } from "@/lib/reembolso/pagamento";
import { origemPagarDaConta, type OrigemPagar } from "@/lib/financeiro/lista-pagar";
import type { AnexoReceberView } from "@/lib/financeiro/anexos-receber";
import { rateioNoValor, type LinhaRateioView } from "@/lib/financeiro/rateio";
import type { Permissoes } from "@/lib/permissoes";
import { idsDasContasDeVeiculo } from "@/lib/veiculos/despesas-server";
import { contasDeFolha, semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

/** O que GET /api/contas-pagar/[id]/detalhe devolve (datas em texto). */
export interface DetalhePagar {
  id: string; numero: string; descricao: string; status: string;
  /** A origem (o "Tipo de despesa"): nota de compra, pedido, repetição, despesa de campo, veículo, comissão ou manual */
  origem: OrigemPagar;
  valorTotal: number; valorPago: number; saldo: number; valorEstimado: boolean;
  dataVencimento: string | null; dataPagamento: string | null; dataCompetencia: string | null; previsaoPagamento: string | null;
  codigoReferencia: string | null; formaPagamento: string | null; observacao: string | null; motivoCancelamento: string | null;
  criadoEm: string;
  agendadoEm: string | null; agendadoPor: string | null;
  /** Aprovar pagamento (null = a empresa não exige, ou não há mais o que aprovar); quem decidiu, quando e o motivo da recusa */
  aprovacao: { situacao: SituacaoAprovacao; por: string | null; em: string | null; motivo: string | null; lancadaPorMim: boolean } | null;
  fornecedor: { id: string | null; nome: string; documento: string | null; ativo: boolean; semCadastro: boolean };
  /** Reembolso de colaborador: o favorecido e para onde pagar (o texto já vem mascarado para quem não pode ver) */
  reembolso: { tecnico: { id: string; nome: string }; tipo: string | null; pendentes: boolean; destino: string | null } | null;
  categoriaId: string | null; categoria: { nome: string; ativo: boolean } | null;
  centroCustoId: string | null; centroCusto: { nome: string; ativo: boolean } | null;
  contaBancariaId: string | null; contaBancaria: { nome: string; ativo: boolean } | null;
  banco: string | null;
  rateio: LinhaRateioView[];
  anexos: AnexoReceberView[];
  projeto: { id: string; numero: string; titulo: string } | null;
  notaCompra: { id: string; numero: string; serie: string } | null;
  pedidoCompra: { id: string; numero: string } | null;
  recorrencia: { id: string; situacao: string; texto: string } | null;
  recorrenciaId: string | null;
  /** O "2/3" da parcela, da duplicata ou da repetição */
  parcelaNumero: number | null; parcelaTotal: number | null; lancamentoId: string | null;
  /** As parcelas do mesmo lançamento (na parcela), com a atual */
  parcelas: { id: string; numero: string; valorTotal: number; saldo: number; status: string; dataVencimento: string | null; parcelaNumero: number | null; parcelaTotal: number | null; agendadoEm: string | null }[];
  linhaDigitavel: string | null; codigoBarrasBoleto: string | null;
  pagamentos: {
    /** `valor` = o dinheiro que saiu; `jurosMulta` = juros + multa (D11); `multa` = a parte que é multa; `desconto` (PR D) */
    id: string; valor: number; jurosMulta: number; multa: number; desconto: number; data: string; formaPagamento: string | null; conta: string | null; observacao: string | null;
    temComprovante: boolean; usuario: string | null; estornadoEm: string | null; motivoEstorno: string | null; estornadoPor: string | null;
  }[];
  /** O pagamento conciliado com o extrato do banco: o Editar só muda a descrição e os anexos */
  baixaConciliadaId?: string | null;
  eventos: { id: string; tipo: string; detalhe: string | null; criadoEm: string; usuario: string | null }[];
  /** Por que não se edita (paga, cancelada); null = edita */
  naoEditar: string | null;
  /** A conta padrão da empresa (vem marcada no Informar pagamento quando a conta não tem uma) */
  contaPadraoId: string | null;
  /** "AAAA-MM": o mês fechado em que a conta conta na competência (a rota preenche) */
  mesFechado?: string | null;
}

/** A despesa para o painel (null = não é da empresa ou não existe) */
export async function detalheContaPagar(empresaId: string, id: string, quem: { id?: string; permissoes?: Permissoes | null; role?: string }): Promise<DetalhePagar | null> {
  const c = await prisma.contaPagar.findFirst({
    where: { id, empresaId, ...SEM_DESPESA_EXCLUIDA },
    include: {
      // Sem o comprovante (arquivo embutido, pesado): quem tem comprovante vem na consulta de baixo
      pagamentos: {
        orderBy: [{ dataPagamento: "desc" }, { criadoEm: "desc" }, { id: "desc" }],
        select: {
          id: true, valor: true, jurosMulta: true, multa: true, desconto: true, dataPagamento: true, formaPagamento: true, banco: true, observacao: true, criadoEm: true,
          estornadoEm: true, motivoEstorno: true,
          estornadoPor: { select: { nome: true } }, usuario: { select: { nome: true } }, contaBancaria: { select: { nome: true } },
        },
      },
      agendadoPor: { select: { nome: true } },
      aprovacaoPor: { select: { nome: true } },
      criadoPor: { select: { nome: true } },
      pedidoCompra: { select: { id: true, numero: true } },
      notaCompra: { select: { id: true, numero: true, serie: true } },
      categoriaFinanceira: { select: { nome: true, ativo: true } },
      centroCusto: { select: { nome: true, ativo: true } },
      projeto: { select: { id: true, numero: true, titulo: true } },
      fornecedorCadastro: { select: { id: true, nome: true, documento: true, ativo: true } },
      recorrencia: { select: { id: true, passoMeses: true, diaVencimento: true, situacao: true } },
      tecnico: { select: { id: true, nome: true } },
      contaBancaria: { select: { nome: true, ativo: true } },
      despesaCampo: { select: { id: true } },
      _count: { select: { despesasReembolso: true, fechamentoLinhas: true } },
      eventos: { orderBy: [{ criadoEm: "desc" }, { id: "desc" }], select: { id: true, tipo: true, detalhe: true, criadoEm: true, usuario: { select: { nome: true } } } },
      rateios: {
        orderBy: [{ ordem: "asc" }, { id: "asc" }],
        select: {
          categoriaId: true, valor: true, percentual: true, categoria: { select: { nome: true } },
          centros: { orderBy: { id: "asc" }, select: { centroCustoId: true, valor: true, percentual: true, centroCusto: { select: { nome: true } } } },
        },
      },
    },
  });
  if (!c) return null;

  // As irmãs da parcela: as do lançamento ou as da mesma compra (nota ou recebimento), que não têm lançamento próprio
  const ondeIrmas = c.lancamentoId ? { lancamentoId: c.lancamentoId }
    : (c.parcelaTotal ?? 0) > 1 && c.notaCompraId ? { notaCompraId: c.notaCompraId }
    : (c.parcelaTotal ?? 0) > 1 && c.recebimentoCompraId ? { recebimentoCompraId: c.recebimentoCompraId } : null;

  const [anexos, irmas, repeticao, contaPadraoId, comComprovante, contasVeiculo, baixaConciliadaId] = await Promise.all([
    anexosDoDetalhePagar(empresaId, c.id, c.lancamentoId),
    ondeIrmas
      ? prisma.contaPagar.findMany({
          where: { empresaId, ...ondeIrmas, ...SEM_DESPESA_EXCLUIDA }, orderBy: [{ parcelaNumero: "asc" }, { dataVencimento: "asc" }],
          select: { id: true, numero: true, valorTotal: true, saldoRestante: true, status: true, dataVencimento: true, parcelaNumero: true, parcelaTotal: true, agendadoEm: true },
        })
      : Promise.resolve([]),
    c.parcelaNumero ? Promise.resolve(new Map<string, { numero: number; total: number | null }>()) : numerosDaRepeticao(empresaId, [c]),
    contaSugeridaNaBaixa(empresaId),
    prisma.pagamentoContaPagar.findMany({ where: { contaPagarId: c.id, comprovante: { not: null } }, select: { id: true } }),
    // O documento ou a manutenção do veículo guarda o id da conta (sem FK): a origem "Despesa de veículo"
    idsDasContasDeVeiculo(empresaId, { in: [c.id] }),
    baixaConciliadaDaConta(prisma, empresaId, "pagar", c.id),
  ]);
  // Parcela de folha no mesmo lançamento: sem a permissão, nem o valor dela nem o anexo do lançamento
  const deFolha = semFolhaPara(quem) ? await contasDeFolha(empresaId, [...irmas.map((p) => p.id), ...(c.lancamentoId ? [c.lancamentoId] : [])]) : new Set<string>();
  // "Tipo de despesa": a origem da conta, pelas mesmas regras da coluna Origem e do filtro (lib/financeiro/lista-pagar)
  const origem = origemPagarDaConta({
    ...c, deVeiculo: contasVeiculo.length > 0, deComissao: c._count.fechamentoLinhas > 0,
    deDespesaCampo: !!c.despesaCampo || c._count.despesasReembolso > 0 || !!c.reembolsoTipo,
  });
  const rep = repeticao.get(c.id);
  const comprovantes = new Set(comComprovante.map((p) => p.id));

  // A linha do tempo: os eventos gravados e o que o pagar já guarda em outras colunas
  const eventos: DetalhePagar["eventos"] = [
    ...c.eventos.map((e) => ({ id: e.id, tipo: e.tipo, detalhe: e.detalhe, criadoEm: e.criadoEm.toISOString(), usuario: e.usuario?.nome ?? null })),
    { id: `criada-${c.id}`, tipo: "CRIADA", detalhe: null, criadoEm: c.criadoEm.toISOString(), usuario: c.criadoPor?.nome ?? null },
    ...(c.agendadoEm ? [{ id: `agendada-${c.id}`, tipo: "AGENDADA", detalhe: null, criadoEm: c.agendadoEm.toISOString(), usuario: c.agendadoPor?.nome ?? null }] : []),
    ...c.pagamentos.flatMap((p) => [
      { id: `pagamento-${p.id}`, tipo: "PAGAMENTO", detalhe: textoDoPagamento(Number(p.valor), Number(p.jurosMulta ?? 0), Number(p.desconto ?? 0)), criadoEm: p.criadoEm.toISOString(), usuario: p.usuario?.nome ?? null },
      ...(p.estornadoEm ? [{ id: `estorno-${p.id}`, tipo: "ESTORNO", detalhe: p.motivoEstorno, criadoEm: p.estornadoEm.toISOString(), usuario: p.estornadoPor?.nome ?? null }] : []),
    ]),
  ].sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));

  const mostrarInteiro = podeVerDadosPagamento(quem.permissoes, quem.role);
  const destino = (c.pagamentoDestino ?? null) as DestinoPagamento | null;
  const situacao = situacaoAprovacao(await exigeAprovacao(empresaId), { ...c, pagamentos: c.pagamentos.filter((p) => !p.estornadoEm) });
  const decidida = situacao === "APROVADA" || situacao === "RECUSADA";

  return {
    id: c.id, numero: c.numero, descricao: c.descricao, status: c.status, origem,
    valorTotal: Number(c.valorTotal), valorPago: Number(c.valorPago), saldo: Number(c.saldoRestante), valorEstimado: c.valorEstimado,
    dataVencimento: iso(c.dataVencimento), dataPagamento: iso(c.dataPagamento), dataCompetencia: iso(c.dataCompetencia), previsaoPagamento: iso(c.previsaoPagamento),
    codigoReferencia: c.codigoReferencia, formaPagamento: c.formaPagamento, observacao: c.observacao, motivoCancelamento: c.motivoCancelamento,
    criadoEm: c.criadoEm.toISOString(),
    agendadoEm: iso(c.agendadoEm), agendadoPor: c.agendadoPor?.nome ?? null,
    aprovacao: situacao && {
      situacao, por: decidida ? c.aprovacaoPor?.nome ?? null : null, em: decidida ? iso(c.aprovacaoEm) : null,
      motivo: situacao === "RECUSADA" ? c.aprovacaoMotivo : null, lancadaPorMim: !!quem.id && c.criadoPorId === quem.id,
    },
    fornecedor: fornecedorDaConta(c),
    reembolso: c.tecnico ? {
      tecnico: c.tecnico, tipo: c.reembolsoTipo, pendentes: c.dadosPagamentoPendentes,
      destino: c.reembolsoTipo && !c.dadosPagamentoPendentes && destino ? resumoDestino(destino, !mostrarInteiro) : null,
    } : null,
    categoriaId: c.categoriaId, categoria: c.categoriaFinanceira,
    centroCustoId: c.centroCustoId, centroCusto: c.centroCusto,
    contaBancariaId: c.contaBancariaId, contaBancaria: c.contaBancaria, banco: c.banco,
    rateio: rateioNoValor(c.rateios.map((r) => ({
      categoriaId: r.categoriaId, valor: Number(r.valor), percentual: Number(r.percentual), categoriaNome: r.categoria.nome,
      centros: r.centros.map((x) => ({ centroCustoId: x.centroCustoId, valor: Number(x.valor), percentual: Number(x.percentual), nome: x.centroCusto.nome })),
    })), Number(c.valorTotal)),
    anexos: c.lancamentoId && deFolha.has(c.lancamentoId) ? anexos.filter((a) => !a.doLancamento) : anexos,
    projeto: c.projeto, notaCompra: c.notaCompra, pedidoCompra: c.pedidoCompra,
    recorrencia: c.recorrencia ? {
      id: c.recorrencia.id, situacao: c.recorrencia.situacao,
      texto: `${textoFrequencia(c.recorrencia.passoMeses)}, dia ${c.recorrencia.diaVencimento}${c.refAno && c.refMes ? ` · ${rotuloCompetencia(c.refAno, c.refMes)}` : ""}`,
    } : null,
    recorrenciaId: c.recorrenciaId,
    parcelaNumero: c.parcelaNumero ?? rep?.numero ?? null,
    parcelaTotal: c.parcelaNumero ? c.parcelaTotal ?? null : rep?.total ?? null,
    lancamentoId: c.lancamentoId,
    parcelas: irmas.filter((p) => !deFolha.has(p.id)).map((p) => ({
      id: p.id, numero: p.numero, valorTotal: Number(p.valorTotal), saldo: Number(p.saldoRestante), status: p.status,
      dataVencimento: iso(p.dataVencimento), parcelaNumero: p.parcelaNumero, parcelaTotal: p.parcelaTotal, agendadoEm: iso(p.agendadoEm),
    })),
    linhaDigitavel: c.linhaDigitavel, codigoBarrasBoleto: c.codigoBarrasBoleto,
    pagamentos: c.pagamentos.map((p) => ({
      id: p.id, valor: Number(p.valor), jurosMulta: Number(p.jurosMulta ?? 0), multa: Number(p.multa ?? 0), desconto: Number(p.desconto ?? 0), data: p.dataPagamento.toISOString(),
      formaPagamento: p.formaPagamento, conta: p.contaBancaria?.nome ?? p.banco ?? null, observacao: p.observacao,
      temComprovante: comprovantes.has(p.id), usuario: p.usuario?.nome ?? null,
      estornadoEm: iso(p.estornadoEm), motivoEstorno: p.motivoEstorno, estornadoPor: p.estornadoPor?.nome ?? null,
    })),
    eventos,
    naoEditar: motivoNaoEditarContaPagar(c),
    baixaConciliadaId,
    contaPadraoId,
  };
}

/** "R$ 110,00 (com R$ 10,00 de juros ou multa)" — o detalhe do pagamento na linha do tempo (PR D: e o desconto) */
export function textoDoPagamento(valor: number, juros: number, desconto = 0): string {
  const brl = (v: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);
  const partes = [juros > 0 ? `com ${brl(juros)} de juros ou multa` : null, desconto > 0 ? `com ${brl(desconto)} de desconto` : null].filter(Boolean);
  return partes.length ? `${brl(valor)} (${partes.join(" e ")})` : brl(valor);
}
