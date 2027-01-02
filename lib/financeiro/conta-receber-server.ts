/**
 * Contas a Receber — gestão (servidor). A empresa vem sempre de quem chama (sessão). Não cria conta:
 * onde/quando a conta nasce fica em lib/financeiro-server.ts (gerarContaReceberDoOrcamento /
 * gerarContaReceberDaMedicao).
 */
import { pedidoNaTela } from "@/lib/financeiro/boleto-pedido";
import { exigirSemConciliacao } from "@/lib/financeiro/conciliacao-guarda";
import { emailDaEmpresaPronto } from "@/lib/financeiro/cobranca-email-server";
import { adaptadorItau } from "@/lib/bancos/itau";
import { cobrancasPorAno, parcelaDoContrato, textoParcela, type ResumoAno } from "@/lib/contratos/parcela";
import { serieDoContrato } from "@/lib/financeiro/serie";
import type { Prisma } from "@prisma/client";
import { lembretesNaoEnviados, TIPO_NAO_ENVIADO, type LembreteNaoEnviado } from "@/lib/financeiro/lembrete-nao-enviado-server";
import { prisma } from "@/lib/prisma";
import { origemDaConta } from "@/lib/financeiro/conta-receber-gestao";
import { calcularRetencoes, retencoesDaMedicao } from "@/lib/financeiro/retencoes";
import { retencoesDaFatura, SELECT_ITEM_RETENCAO } from "@/lib/financeiro/retencao-por-servico";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { rotuloMedicao } from "@/lib/faturamento/fatura";
import { faturamentoDaOs, faturamentoDoOrcamento } from "@/lib/faturamento/faturar-server";
import { recebidoDaConta, saldoDaConta } from "@/lib/financeiro/parcelas";
import { recebidoPelaRenegociacao } from "@/lib/financeiro/recebido-renegociado-server";
import { detalheDaRenegociacao } from "@/lib/financeiro/renegociacao-server";
import { baixaConciliadaDaConta } from "@/lib/financeiro/conciliacao-guarda";
import { temBaixaAntiga } from "@/lib/financeiro/perda-estorno";
import { anexosDaGaveta } from "@/lib/financeiro/anexos-receber-server";
import { formatarMoeda, LABELS_STATUS_CONTA_RECEBER } from "@/lib/utils";
import { contarProximasEmAberto } from "@/lib/financeiro/recorrencia-receber-server";
import { contaSugeridaNaBaixa } from "@/lib/financeiro/conta-padrao";
import { nomeDoCliente } from "@/lib/financeiro/sem-cliente";
import { comMesAberto } from "@/lib/financeiro/mes-fechado-server";
import { cobrancaCombinada } from "@/lib/financeiro-status";

type Cliente = Prisma.TransactionClient | typeof prisma;

export async function registrarEventoCR(
  e: { empresaId: string; contaReceberId: string; tipo: string; detalhe?: string | null; usuarioId?: string | null },
  db: Cliente = prisma,
) {
  await db.contaReceberEvento.create({
    data: { empresaId: e.empresaId, contaReceberId: e.contaReceberId, tipo: e.tipo, detalhe: e.detalhe ?? null, usuarioId: e.usuarioId ?? null },
  });
}

/**
 * Excluir (lógico) uma conta a receber: ela sai das listas e dos totais (CANCELADA, com `excluidaEm`); o registro e o
 * histórico ficam (evento "Excluída"). Só exclui se ainda não foi excluída: dois cliques não gravam dois eventos. Quem
 * chama confere antes a regra (motivoNaoExcluir). Usam o Excluir da linha e o desfazer do lote de receitas importadas.
 * Devolve se excluiu.
 */
export function excluirContaReceber(
  db: Prisma.TransactionClient,
  p: {
    empresaId: string; usuarioId?: string | null; justificativa?: string | null;
    conta: { id: string; numero: string; valor: unknown; status: string; canceladaEm: Date | null; motivoCancelamento: string | null };
  },
): Promise<boolean> {
  return comMesAberto(db, p.empresaId, { receber: { id: p.conta.id } }, () => excluirContaReceberSemTrava(db, p));
}

export async function excluirContaReceberSemTrava(
  db: Cliente,
  p: {
    empresaId: string; usuarioId?: string | null; justificativa?: string | null;
    conta: { id: string; numero: string; valor: unknown; status: string; canceladaEm: Date | null; motivoCancelamento: string | null };
  },
): Promise<boolean> {
  const c = p.conta;
  // Baixa conciliada com o extrato do banco: não exclui sem desfazer a conciliação (lib/financeiro/conciliacao-guarda)
  await exigirSemConciliacao(db, { empresaId: p.empresaId, alvo: { contasReceber: [c.id] }, acao: "excluir" });
  const r = await db.contaReceber.updateMany({
    where: { id: c.id, empresaId: p.empresaId, excluidaEm: null },
    data: { excluidaEm: new Date(), status: "CANCELADO", canceladaEm: c.canceladaEm ?? new Date(), motivoCancelamento: c.motivoCancelamento ?? "Excluída" },
  });
  if (!r.count) return false;
  await registrarEventoCR({
    empresaId: p.empresaId, contaReceberId: c.id, tipo: "EXCLUIDA", usuarioId: p.usuarioId ?? null,
    detalhe: [`${c.numero} — ${formatarMoeda(Number(c.valor))} (situação anterior: ${LABELS_STATUS_CONTA_RECEBER[c.status] ?? c.status})`, p.justificativa].filter(Boolean).join(" · "),
  }, db);
  return true;
}

/** A conta com o que as regras precisam (status, origem, boleto, notas). Excluída também volta (para recusar com motivo). */
export function contaParaGestao(empresaId: string, id: string) {
  return prisma.contaReceber.findFirst({
    where: { id, empresaId },
    include: { notasFiscais: { select: { status: true } } },
  });
}

/** Relatório único (d): o selo do relatório na conta mostra o número da OS (um por OS; o REL-n fica só no banco) */
export function relatoriosDaOs(rs: { id: string; ordemServicoId: string; ordemServico: { numero: string } }[]) {
  const vistos = new Set<string>();
  return rs.filter((r) => !vistos.has(r.ordemServicoId) && !!vistos.add(r.ordemServicoId)).map((r) => ({ id: r.id, numero: r.ordemServico.numero }));
}

/** O que a gaveta precisa da origem (a parcela usa a do lançamento) */
const INCLUDE_ORIGEM = {
      medicao: {
        select: {
          id: true, numero: true, status: true, avulsa: true, valorTotal: true, valorLiquido: true, valorRetencoes: true,
          retIssAliquota: true, retIrAliquota: true, retPisAliquota: true, retCofinsAliquota: true, retCsllAliquota: true, retInssAliquota: true,
          itens: { select: { ...SELECT_ITEM_RETENCAO, descricao: true, quantidade: true, valorUnitario: true, ordemServicoId: true, orcamentoId: true }, orderBy: { ordem: "asc" } },
          relatorios: { select: { id: true, numero: true, ordemServicoId: true, ordemServico: { select: { numero: true } } } },
        },
      },
      orcamento: {
        select: {
          id: true, codigo: true, nome: true,
          servicos: { select: { descricao: true, quantidade: true, valorUnitario: true, valorTotal: true }, orderBy: { ordem: "asc" } },
          produtos: { select: { descricao: true, quantidade: true, valorUnitario: true, valorTotal: true }, orderBy: { ordem: "asc" } },
          osGerada: { select: { id: true } },
          ordensServico: { select: { ordemServicoId: true } },
        },
      },
      // Número da parcela (18/12): a vigência do contrato dá o "7/12" da cobrança da competência
      contrato: { select: { id: true, numero: true, dataInicio: true, dataFim: true, periodicidade: true, intervaloMeses: true } },
      projeto: { select: { id: true, numero: true, titulo: true } },
      projetoMedicao: { select: { numero: true } },
      notasFiscais: { select: { id: true, numero: true, status: true }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }] },
} satisfies Prisma.ContaReceberInclude;

/** O histórico da conta: os eventos gravados e os lembretes que não saíram, o mais novo primeiro */
function linhaDoTempo(eventos: { id: string; tipo: string; detalhe: string | null; criadoEm: Date; usuario: { nome: string } | null }[], naoEnviados: LembreteNaoEnviado[]) {
  const linhas = eventos.map((e) => ({ id: e.id, tipo: e.tipo, detalhe: e.detalhe, criadoEm: e.criadoEm, usuario: e.usuario?.nome ?? null }));
  if (!naoEnviados.length) return linhas;
  return [...linhas, ...naoEnviados.map((l) => ({ id: l.id, tipo: TIPO_NAO_ENVIADO, detalhe: l.detalhe, criadoEm: l.em, usuario: null }))]
    .sort((a, b) => b.criadoEm.getTime() - a.criadoEm.getTime());
}

/** Detalhes para a gaveta: origem com links, OS ligadas, boleto, notas, parcelas, recebimentos e a linha do tempo. */
export async function detalhesDaConta(empresaId: string, id: string) {
  const conta = await prisma.contaReceber.findFirst({
    where: { id, empresaId, excluidaEm: null },
    include: {
      ...INCLUDE_ORIGEM,
      // O painel "Detalhe do lançamento" monta as ações sozinho (fora da lista também: a aba Cobrança da OS): o
      // contato da cobrança (WhatsApp, e-mail) vem junto
      cliente: {
        select: {
          id: true, nome: true, nomeFantasia: true, cpfCnpj: true, email: true, telefone: true, celular: true, whatsappFaturamento: true, emailsFaturamento: true,
        },
      },
      categoriaFinanceira: { select: { id: true, nome: true, cor: true, ativo: true } },
      centroCusto: { select: { id: true, nome: true, ativo: true } },
      contaBancaria: { select: { id: true, nome: true, ativo: true } },
      eventos: { orderBy: [{ criadoEm: "desc" }, { id: "desc" }], select: { id: true, tipo: true, detalhe: true, criadoEm: true, usuario: { select: { nome: true } } } },
      recebimentos: {
        orderBy: [{ data: "asc" }, { criadoEm: "asc" }, { id: "asc" }],
        select: {
          id: true, valor: true, jurosMulta: true, desconto: true, multa: true, tarifa: true, data: true, formaPagamento: true, origem: true, observacao: true, contaBancaria: { select: { nome: true } }, usuario: { select: { nome: true } },
          estornadoEm: true, motivoEstorno: true, estornadoPor: { select: { nome: true } },
        },
      },
      perdaPor: { select: { nome: true } },
      // Repetir lançamento (PR 4): o total do "5/12"
      recorrencia: { select: { ocorrencias: true } },
      // Rateio (PR 3): a gaveta mostra o rateio inteiro
      rateios: {
        orderBy: [{ ordem: "asc" }, { id: "asc" }],
        select: {
          categoriaId: true, valor: true, percentual: true, categoria: { select: { nome: true, cor: true } },
          centros: { orderBy: { id: "asc" }, select: { centroCustoId: true, valor: true, percentual: true, centroCusto: { select: { nome: true } } } },
        },
      },
    },
  });
  if (!conta) return null;
  // Parcela: origem, itens, retenções e notas são os do lançamento (a conta que foi dividida)
  const lanc = conta.lancamentoId
    ? await prisma.contaReceber.findFirst({ where: { id: conta.lancamentoId, empresaId }, include: INCLUDE_ORIGEM })
    : null;
  const c = { ...conta, ...(lanc ? {
    medicaoId: lanc.medicaoId, orcamentoId: lanc.orcamentoId, contratoId: lanc.contratoId,
    medicao: lanc.medicao, orcamento: lanc.orcamento, contrato: lanc.contrato, notasFiscais: lanc.notasFiscais,
  } : {}) };
  // As parcelas do mesmo parcelamento (a parcela vê as irmãs; o lançamento vê todas)
  const grupo = lanc?.id ?? (conta.status === "PARCELADO" ? conta.id : null);
  const parcelas = grupo
    ? await prisma.contaReceber.findMany({
        where: { lancamentoId: grupo, empresaId, excluidaEm: null }, orderBy: { parcelaNumero: "asc" },
        select: { id: true, numero: true, valor: true, valorRecebido: true, status: true, dataVencimento: true, parcelaNumero: true, parcelaTotal: true, boletoStatus: true },
      })
    : [];

  const idsOs = new Set<string>();
  c.medicao?.itens.forEach((i) => i.ordemServicoId && idsOs.add(i.ordemServicoId));
  c.medicao?.relatorios.forEach((r) => idsOs.add(r.ordemServicoId));
  if (c.orcamento?.osGerada) idsOs.add(c.orcamento.osGerada.id);
  c.orcamento?.ordensServico.forEach((v) => idsOs.add(v.ordemServicoId));
  const ordens = idsOs.size
    ? await prisma.ordemServico.findMany({ where: { id: { in: [...idsOs] }, empresaId }, select: { id: true, numero: true }, orderBy: { numero: "asc" } })
    : [];

  const num = (v: unknown) => Number(v ?? 0);
  // Renegociação: para onde foi (original) e de onde veio (a conta nova ou parcela dela)
  const reneg = await detalheDaRenegociacao(prisma, conta);
  // Anexos (PR 5): os da conta e, na parcela, os do lançamento
  const anexos = await anexosDaGaveta(empresaId, conta.id, lanc?.id ?? null);
  // P5 — "Faturas desta venda": quando a origem foi faturada em partes, as faturas irmãs (valor, parte,
  // status, nota) para a gaveta destacar a desta conta. Leitura pura; só quando há mais de uma fatura viva.
  // A origem vem da conta (orcamentoId) ou dos itens da medição avulsa (orçamento ou OS faturados).
  const orcOrigem = c.orcamentoId ?? (c.medicao?.avulsa ? c.medicao.itens.find((i) => i.orcamentoId)?.orcamentoId ?? null : null);
  const osOrigem = !orcOrigem && c.medicao?.avulsa ? c.medicao.itens.find((i) => i.ordemServicoId)?.ordemServicoId ?? null : null;
  const fat = orcOrigem ? await faturamentoDoOrcamento(orcOrigem, empresaId)
    : osOrigem ? await faturamentoDaOs(osOrigem) : null;
  const faturamento = fat && fat.faturas.length > 1
    ? { total: fat.total, faturado: fat.faturado, saldo: fat.saldo, faturas: fat.faturas }
    : null;
  const itens = c.medicao
    ? c.medicao.itens.map((i) => ({ descricao: i.descricao, quantidade: num(i.quantidade), valorUnitario: num(i.valorUnitario), valorTotal: num(i.valorTotal) }))
    : c.orcamento
      ? [...c.orcamento.servicos, ...c.orcamento.produtos].map((i) => ({ descricao: i.descricao, quantidade: num(i.quantidade), valorUnitario: num(i.valorUnitario), valorTotal: num(i.valorTotal) }))
      : [];

  // Repetição: quantas seguintes ainda estão em aberto (Editar e Cancelar perguntam o alcance)
  const proximas = conta.recorrenciaId ? (await contarProximasEmAberto(prisma, empresaId, [conta])).get(conta.id) ?? 0 : 0;

  const pedidoBoleto = pedidoNaTela(c);
  const naoEnviados = await lembretesNaoEnviados(empresaId, { id });
  return {
    id: c.id, numero: c.numero, descricao: c.descricao, valor: num(c.valor), status: c.status,
    valorBruto: conta.valorBruto == null ? null : num(conta.valorBruto),
    // Painel "Detalhe do lançamento" (PR A): o que as ações da conta precisam quando ela não está na página da lista
    clienteId: c.cliente?.id ?? "",
    whatsapp: c.cliente?.whatsappFaturamento ?? c.cliente?.celular ?? c.cliente?.telefone ?? null,
    email: c.cliente?.emailsFaturamento?.[0] ?? c.cliente?.email ?? null,
    centroCustoId: c.centroCustoId, contaBancariaId: c.contaBancariaId, contaBancariaInativa: c.contaBancaria?.ativo === false,
    descontoAntecipado: c.descontoAntecipado == null ? null : num(c.descontoAntecipado), lembreteDiasAntes: c.lembreteDiasAntes,
    boletoEmitidoEm: c.boletoEmitidoEm, boletoVencimento: c.boletoVencimento, boletoLinhaDigitavel: c.boletoLinhaDigitavel,
    boletoCodigoBarras: c.boletoCodigoBarras, boletoPixCopiaECola: c.boletoPixCopiaECola, boletoBanco: c.boletoBanco,
    valorPerda: c.valorPerda == null ? null : num(c.valorPerda),
    recorrenciaId: conta.recorrenciaId, recorrenciaProximas: proximas,
    /** "Recorrente" (Sim/Não) do Conta Azul: a conta (ou o lançamento da parcela) nasceu de uma repetição */
    recorrente: !!(conta.recorrenciaId || lanc?.recorrenciaId),
    projetoId: lanc ? lanc.projetoId : c.projetoId, projetoMedicaoId: lanc ? lanc.projetoMedicaoId : c.projetoMedicaoId,
    projetoMedicaoNumero: (lanc ?? c).projetoMedicao?.numero ?? null, projetoRetencao: lanc ? lanc.projetoRetencao : c.projetoRetencao,
    // Baixa parcial: quanto entrou e quanto falta; cada recebimento
    valorRecebido: recebidoDaConta(c), saldo: saldoDaConta(c),
    recebimentos: conta.recebimentos.map((r) => ({
      id: r.id, valor: num(r.valor), jurosMulta: num(r.jurosMulta), desconto: num(r.desconto), multa: num(r.multa), tarifa: num(r.tarifa), data: r.data, formaPagamento: r.formaPagamento, origem: r.origem, observacao: r.observacao,
      contaBancaria: r.contaBancaria?.nome ?? null, usuario: r.usuario?.nome ?? null,
      estornadoEm: r.estornadoEm, motivoEstorno: r.motivoEstorno, estornadoPor: r.estornadoPor?.nome ?? null,
    })),
    /** O recebimento conciliado com o extrato do banco: o Editar só muda a descrição e os anexos */
    baixaConciliadaId: await baixaConciliadaDaConta(prisma, empresaId, "receber", c.id),
    // Baixa total antiga (de antes do histórico): estornável como um recebimento só
    baixaAntiga: temBaixaAntiga(conta) && !conta.recebimentos.some((r) => !r.estornadoEm),
    // Perda: quanto, quando, por quê e quem marcou
    perda: conta.status === "PERDA" ? {
      valor: num(conta.valorPerda), em: conta.perdaEm, motivo: conta.motivoPerda, por: conta.perdaPor?.nome ?? null,
    } : null,
    renegociadaEm: reneg.renegociadaEm,
    renegociacao: reneg.renegociacao,
    // Parcelas: a própria (n/N), o lançamento e as irmãs
    parcelaNumero: conta.parcelaNumero, parcelaTotal: conta.parcelaTotal, lancamentoId: conta.lancamentoId,
    // Repetição: a ocorrência "5/12"
    recorrenciaNumero: conta.recorrenciaNumero, recorrenciaTotal: conta.recorrencia?.ocorrencias ?? null,
    // Contrato: a cobrança da competência "7/12" (sem fim, "7")
    ...serieDoContrato(conta),
    lancamento: lanc ? { id: lanc.id, numero: lanc.numero, valor: num(lanc.valor), medicaoId: lanc.medicaoId, projetoId: lanc.projetoId } : null,
    parcelas: parcelas.map((x) => ({
      id: x.id, numero: x.numero, valor: num(x.valor), status: x.status, dataVencimento: x.dataVencimento,
      parcelaNumero: x.parcelaNumero, parcelaTotal: x.parcelaTotal, boletoStatus: x.boletoStatus,
      valorRecebido: recebidoDaConta(x), saldo: saldoDaConta(x),
    })),
    dataVencimento: c.dataVencimento, dataRecebimento: c.dataRecebimento, criadoEm: c.criadoEm,
    formaPagamento: c.formaPagamento, banco: c.banco, observacao: c.observacao,
    dataCompetencia: c.dataCompetencia, codigoReferencia: c.codigoReferencia, nsu: c.nsu,
    // PR 6: a data em que o cliente disse que paga
    previsaoRecebimento: c.previsaoRecebimento,
    canceladaEm: c.canceladaEm, motivoCancelamento: c.motivoCancelamento,
    categoriaId: c.categoriaId, categoria: c.categoria, categoriaFinanceira: c.categoriaFinanceira,
    centroCusto: c.centroCusto, contaBancaria: c.contaBancaria,
    rateio: conta.rateios.map((r) => ({
      categoriaId: r.categoriaId, valor: num(r.valor), percentual: num(r.percentual), categoriaNome: r.categoria.nome, categoriaCor: r.categoria.cor,
      centros: r.centros.map((x) => ({ centroCustoId: x.centroCustoId, valor: num(x.valor), percentual: num(x.percentual), nome: x.centroCusto.nome })),
    })),
    anexos,
    cliente: { id: c.cliente?.id ?? "", nome: nomeDoCliente(c.cliente), cpfCnpj: c.clienteCnpj ?? c.cliente?.cpfCnpj ?? null },
    origem: origemDaConta(c),
    medicao: c.medicao ? { id: c.medicao.id, numero: c.medicao.numero, avulsa: c.medicao.avulsa, rotulo: rotuloMedicao(c.medicao), relatorios: relatoriosDaOs(c.medicao.relatorios) } : null,
    // Faturas da venda (origem faturada em partes); null quando é fatura única (sem consolidação a mostrar)
    faturamento,
    // Bruto, cada retenção e o líquido — quando a medição tem retenção marcada ou a receita avulsa (o lançamento, na
    // parcela) nasceu com retenção na fonte
    retencoes: c.medicao && num(c.medicao.valorRetencoes) > 0 ? retencoesDaFatura(c.medicao)
      : num((lanc ?? conta).valorRetencoes) > 0 && (lanc ?? conta).valorBruto != null ? calcularRetencoes(num((lanc ?? conta).valorBruto), retencoesDaMedicao(lanc ?? conta)) : null,
    orcamento: c.orcamento ? { id: c.orcamento.id, codigo: c.orcamento.codigo, nome: c.orcamento.nome } : null,
    contrato: c.contrato,
    projeto: c.projeto,
    ordens,
    itens,
    boleto: c.boletoStatus ? {
      status: c.boletoStatus, emitidoEm: c.boletoEmitidoEm, vencimento: c.boletoVencimento,
      linhaDigitavel: c.boletoLinhaDigitavel ?? c.boletoCodigoBarras, temPdf: !!c.boletoId, banco: c.boletoBanco,
    } : null,
    ...(pedidoBoleto ? { pedidoBoleto } : {}),
    notas: c.notasFiscais,
    notificacaoEnviadaEm: c.notificacaoEnviadaEm,
    eventos: linhaDoTempo(conta.eventos, naoEnviados),
    notasParaRegra: c.notasFiscais.map((n) => ({ status: n.status })),
    medicaoId: c.medicaoId, orcamentoId: c.orcamentoId, contratoId: c.contratoId, boletoStatus: c.boletoStatus,
  };
}

/**
 * O que vale para a empresa toda e as ações da conta usam (o painel aberto fora da lista: link direto, aba Cobrança da
 * OS): a integração do Banco Inter ligada (boleto), quem cobra e a chave PIX (mensagem de cobrança) e a conta bancária
 * padrão (vem marcada no Informar recebimento). A lista manda os mesmos pela página.
 */
export async function contextoDasAcoes(empresaId: string) {
  const [integracao, empresa, contaPadraoId, emailAtivo] = await Promise.all([
    prisma.integracaoInter.findUnique({ where: { empresaId }, select: { ativo: true } }),
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true, nomeFantasia: true, pixChave: true } }),
    contaSugeridaNaBaixa(empresaId),
    // O "Enviar" da cobrança por e-mail (prova 22/12): só com o e-mail da empresa configurado
    emailDaEmpresaPronto(empresaId),
  ]);
  return {
    // O nome ficou do Inter: é "há banco de boleto ligado" (o Inter, como sempre, ou o Itaú)
    interAtivo: !!integracao?.ativo || await adaptadorItau.ativo(empresaId),
    remetente: empresa ? { empresa: nomeExibido(empresa), pix: empresa.pixChave, emailAtivo } : null,
    contaPadraoId,
  };
}

export interface ContaResumo {
  id: string; numero: string; valor: number; status: string; dataVencimento: Date | null;
  valorRecebido: number; parcelaNumero: number | null; parcelaTotal: number | null;
  /** Contratos PR3: a competência (do contrato) e o rótulo "Parcela X de N" (derivado, só nas cobranças do contrato) */
  refAno?: number | null; refMes?: number | null; rotulo?: string | null;
  /** Vem de uma fatura (cobrancaCombinada) */
  faturada?: boolean;
}

const RESUMO = { id: true, numero: true, valor: true, status: true, dataVencimento: true, valorRecebido: true, parcelaNumero: true, parcelaTotal: true, refAno: true, refMes: true, medicaoId: true, projetoId: true, lancamento: { select: { medicaoId: true, projetoId: true } } } as const;
type LinhaResumo = { medicaoId: string | null; projetoId: string | null; lancamento: { medicaoId: string | null; projetoId: string | null } | null; id: string; numero: string; valor: unknown; status: string; dataVencimento: Date | null; valorRecebido: unknown; parcelaNumero: number | null; parcelaTotal: number | null; refAno: number | null; refMes: number | null };

/** A conta parcelada (o lançamento) aparece pelas parcelas dela — são elas as cobranças */
async function resumir(xs: LinhaResumo[]): Promise<ContaResumo[]> {
  const lancamentos = xs.filter((x) => x.status === "PARCELADO").map((x) => x.id);
  const parcelas = lancamentos.length
    ? await prisma.contaReceber.findMany({ where: { lancamentoId: { in: lancamentos }, excluidaEm: null }, select: { ...RESUMO, lancamentoId: true }, orderBy: [{ parcelaNumero: "asc" }] })
    : [];
  const linhas = xs.flatMap((x) => (x.status === "PARCELADO" ? parcelas.filter((p) => p.lancamentoId === x.id) : [x]));
  return linhas.map((x) => ({
    id: x.id, numero: x.numero, valor: Number(x.valor), status: x.status, dataVencimento: x.dataVencimento,
    valorRecebido: Number(x.valorRecebido), parcelaNumero: x.parcelaNumero, parcelaTotal: x.parcelaTotal,
    refAno: x.refAno, refMes: x.refMes, faturada: cobrancaCombinada(x),
  }));
}

const ABERTAS = new Set(["PREVISTO", "A_RECEBER", "ATRASADO"]);

/**
 * Anotações 02/12 — as cobranças de um CONTRATO para a visualização dele: as próximas (em aberto, da que vence
 * primeiro) e as últimas (recebidas, perdidas, renegociadas — da mais recente). A parcelada aparece pelas parcelas.
 * Sem as canceladas. Quem chama só pede para quem vê o financeiro.
 */
export async function cobrancasDoContrato(empresaId: string, contratoId: string, limite = { proximas: 3, ultimas: 6 }): Promise<CobrancasDoContrato> {
  const [linhas, contrato] = await Promise.all([
    prisma.contaReceber.findMany({ where: { empresaId, contratoId, excluidaEm: null, status: { not: "CANCELADO" } }, select: RESUMO, orderBy: { dataVencimento: "asc" } }),
    prisma.contrato.findFirst({ where: { id: contratoId, empresaId }, select: { dataInicio: true, dataFim: true, periodicidade: true, intervaloMeses: true } }),
  ]);
  // Contratos PR3: "Parcela X de N" na cobrança da competência (a parcela de uma conta parcelada mantém o "Parcela x/y" dela)
  const xs = (await resumir(linhas)).map((c) => {
    if (!contrato || c.parcelaNumero != null || c.refAno == null || c.refMes == null) return c;
    const p = parcelaDoContrato(contrato, c.refAno, c.refMes);
    return p ? { ...c, rotulo: textoParcela(p) } : c;
  });
  // Caçada 29ª volta: o dinheiro da conta renegociada entra na conta nova, que não é do contrato
  const renegociado = await recebidoPelaRenegociacao(prisma, empresaId, xs);
  const porAno = cobrancasPorAno(xs.map((c) => ({ ...c, renegociado: renegociado.get(c.id) })));
  const vence = (c: ContaResumo) => c.dataVencimento?.getTime() ?? 0;
  const abertas = xs.filter((c) => ABERTAS.has(c.status)).sort((a, b) => vence(a) - vence(b));
  const outras = xs.filter((c) => !ABERTAS.has(c.status) && c.status !== "CANCELADO").sort((a, b) => vence(b) - vence(a));
  return { proximas: abertas.slice(0, limite.proximas), ultimas: outras.slice(0, limite.ultimas), total: xs.length, porAno };
}
export type CobrancasDoContrato = { proximas: ContaResumo[]; ultimas: ContaResumo[]; total: number; porAno: ResumoAno[] };

/** Contas a receber de um orçamento, de uma medição ou de uma OS (pela medição ou pelo orçamento ligado). */
export async function contasVinculadas(empresaId: string, de: { orcamentoId?: string; medicaoId?: string; ordemServicoId?: string }): Promise<ContaResumo[]> {
  const base = { empresaId, excluidaEm: null };
  if (de.orcamentoId) return await resumir(await prisma.contaReceber.findMany({ where: { ...base, orcamentoId: de.orcamentoId }, select: RESUMO, orderBy: [{ criadoEm: "asc" }, { id: "asc" }] }));
  if (de.medicaoId) return await resumir(await prisma.contaReceber.findMany({ where: { ...base, medicaoId: de.medicaoId }, select: RESUMO, orderBy: [{ criadoEm: "asc" }, { id: "asc" }] }));
  if (de.ordemServicoId) {
    const os = de.ordemServicoId;
    return await resumir(await prisma.contaReceber.findMany({
      where: {
        ...base,
        OR: [
          { medicao: { itens: { some: { ordemServicoId: os } } } },
          // O material de campo do contrato: a linha da fatura aponta para o item da OS
          { medicao: { itens: { some: { osItem: { is: { ordemServicoId: os } } } } } },
          { medicao: { relatorios: { some: { ordemServicoId: os } } } },
          { orcamento: { ordensServico: { some: { ordemServicoId: os } } } },
          { orcamento: { osGerada: { id: os } } },
        ],
      },
      select: RESUMO, orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    }));
  }
  return [];
}
