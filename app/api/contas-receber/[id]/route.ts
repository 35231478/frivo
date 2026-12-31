import { lerAlcanceExclusao, lerMotivoExclusao } from "@/lib/financeiro/excluir-lancamento";
import { excluirComAlcance, excluirLancamentoReceber } from "@/lib/financeiro/excluir-lancamento-server";
import { agendarPush } from "@/lib/push/eventos";
import { notificarRecebimento } from "@/lib/push/eventos-financeiro";
import type { Prisma } from "@prisma/client";
import { ErroMudouAgora, compararEdicao, corpoMudou, type CampoAtual } from "@/lib/ao-mesmo-tempo/edicao";
import { quemEditouReceber } from "@/lib/ao-mesmo-tempo/quem-server";
import { contaConciliada } from "@/lib/financeiro/lancamento-conciliado-server";
import { prepararEscolha } from "@/lib/clientes/escolha-server";
import { motivoEdicaoConciliada } from "@/lib/financeiro/lancamento-conciliado";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { erroDeValidacao, erroNoCampo } from "@/lib/forms/erros-server";
import { baixaFutura, msgBaixaFutura } from "@/lib/financeiro/baixa-futura";
import { ehRenegociacao } from "@/lib/financeiro/renegociacao-server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { vencimentoOriginalAoTrocar } from "@/lib/financeiro/vencimento-original";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { categoriaParaGravar, centroCustoParaGravar, contaBancariaParaGravar, respostaRefEmpresa } from "@/lib/ref-empresa";
import { contaReceberUpdateSchema, diaQueExiste } from "@/lib/validations";
import { chaveDiaCivil } from "@/lib/fuso";
import { formatarMoeda, LABELS_FORMA_PAGAMENTO } from "@/lib/utils";
import {
  ALCANCES, descreverAlteracoes, motivoNaoCancelar, motivoNaoExcluir, motivoNaoReceber, motivoNaoTrocarCliente, travaDaBaixa, travasDaConta,
} from "@/lib/financeiro/conta-receber-gestao";
import { contextoDasAcoes, detalhesDaConta, excluirContaReceber, registrarEventoCR } from "@/lib/financeiro/conta-receber-server";
import { statusReceberPeloVencimento } from "@/lib/financeiro-server";
import { ErroConta, corpoErroConta, registrarRecebimento } from "@/lib/financeiro/parcelas-server";
import { distribuirRateio, motivoRateioInvalido, rotuloCategorias, temRateio, type LinhaRateio } from "@/lib/financeiro/rateio";
import { ErroRateio, camposDoPrincipal, conferirRateio, gravarRateio, lerRateio, rateioSchema } from "@/lib/financeiro/rateio-receber-server";
import { aplicarNasProximas, cancelarProximas, type MudancasDaOcorrencia } from "@/lib/financeiro/recorrencia-receber-server";
import { comRecusaDaConta } from "@/lib/financeiro/resposta-conta";
import { comMesAberto, mesFechadoDasContas } from "@/lib/financeiro/mes-fechado-server";
import { confirmarQuitadas } from "@/lib/financeiro/confirmacao-pagamento";

/**
 * O corpo da edição + o rateio (PR 3): uma lista troca as linhas; null tira o rateio (a categoria e o centro de custo
 * do corpo voltam a valer). Sem rateio no corpo, o rateio que a conta tem vai para o valor novo, na proporção.
 * O alcance (PR 4), na ocorrência da repetição: "esta" (o padrão) ou "proximas" (esta e as próximas em aberto da mesma
 * regra; editar leva a mesma mudança, menos as datas, e cancelar cancela as próximas).
 */
const schemaEdicao = contaReceberUpdateSchema.extend({ rateio: rateioSchema.optional().nullable(), alcance: z.enum(ALCANCES).optional() });
const MSG_VALOR_E_BAIXA = "Salve primeiro o novo valor da conta e depois informe o recebimento.";
const MSG_DATA_RECEBIMENTO = "Data do recebimento inválida. Confira o dia, o mês e o ano.";
const MSG_STATUS_PELA_ACAO = "Para marcar como perda, reabrir, renegociar ou parcelar, use a ação da conta.";
const textoRateio = (ls: readonly LinhaRateio[]) => (temRateio(ls) ? rotuloCategorias(ls.length) : "sem rateio");

type Params = { params: Promise<{ id: string }> };

/** O que a edição grava, como está agora (lib/ao-mesmo-tempo/edicao) */
const camposDaConta = (c: Prisma.ContaReceberGetPayload<{ include: { cliente: { select: { nome: true; nomeFantasia: true } }; categoriaFinanceira: { select: { nome: true } }; centroCusto: { select: { nome: true } }; contaBancaria: { select: { nome: true } } } }>, rateio: LinhaRateio[]): Record<string, CampoAtual> => ({
  clienteId: { rotulo: "Cliente", valor: c.clienteId, texto: c.cliente ? nomeExibido(c.cliente) : null },
  descricao: { rotulo: "Descrição", valor: c.descricao },
  valor: { rotulo: "Valor", valor: c.valor, texto: formatarMoeda(Number(c.valor)), tipo: "numero" },
  dataVencimento: { rotulo: "Vencimento", valor: c.dataVencimento, tipo: "dia" },
  formaPagamento: { rotulo: "Forma de pagamento", valor: c.formaPagamento, texto: c.formaPagamento ? LABELS_FORMA_PAGAMENTO[c.formaPagamento] : null },
  categoriaId: { rotulo: "Categoria", valor: c.categoriaId, texto: c.categoriaFinanceira?.nome ?? null },
  centroCustoId: { rotulo: "Centro de custo", valor: c.centroCustoId, texto: c.centroCusto?.nome ?? null },
  contaBancariaId: { rotulo: "Conta bancária", valor: c.contaBancariaId, texto: c.contaBancaria?.nome ?? null },
  observacao: { rotulo: "Observação", valor: c.observacao },
  dataCompetencia: { rotulo: "Competência", valor: c.dataCompetencia, tipo: "dia" },
  codigoReferencia: { rotulo: "Código de referência", valor: c.codigoReferencia },
  nsu: { rotulo: "NSU", valor: c.nsu },
  previsaoRecebimento: { rotulo: "Previsão de recebimento", valor: c.previsaoRecebimento, tipo: "dia" },
  rateio: { rotulo: "Rateio", valor: temRateio(rateio) ? rateio : null, texto: textoRateio(rateio), tipo: "rateio" },
});

/**
 * O painel "Detalhe do lançamento" (origem, itens, boleto, notas, histórico) e o `contexto` das ações (boleto do Inter,
 * remetente da cobrança, conta padrão): o painel funciona fora da lista também (aba Cobrança da OS, link direto).
 */
export async function GET(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const empresaId = guard.session.user!.empresaId;
  const d = await detalhesDaConta(empresaId, id);
  if (!d) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  const [contexto, fechados] = await Promise.all([contextoDasAcoes(empresaId), mesFechadoDasContas(empresaId, "receber", [id])]);
  return NextResponse.json({ ...d, contexto, mesFechado: fechados.get(id) ?? null });
}

/**
 * Edição completa, baixa TOTAL (status RECEBIDO — pelo mesmo caminho único da baixa parcial:
 * registrarRecebimento) e cancelamento (status CANCELADO, com motivo). As regras (o que pode e o que
 * fica travado) são as mesmas da tela: lib/financeiro/conta-receber-gestao.
 */
export async function PUT(req: NextRequest, { params }: Params) {
  return comRecusaDaConta(() => editar(req, { params }));
}

async function editar(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id } = await params;
  const empresaId = session.user!.empresaId;
  const usuarioId = session.user!.id;

  const existente = await prisma.contaReceber.findFirst({
    where: { id, empresaId, excluidaEm: null },
    include: {
      notasFiscais: { select: { status: true } }, cliente: { select: { nome: true, nomeFantasia: true } },
      categoriaFinanceira: { select: { nome: true } }, centroCusto: { select: { nome: true } }, contaBancaria: { select: { nome: true } },
    },
  });
  if (!existente) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  // O lançamento parcelado não se edita: o dinheiro (e as ações) estão nas parcelas
  if (existente.status === "PARCELADO") return NextResponse.json({ erro: "Conta parcelada: edite as parcelas." }, { status: 409 });

  const corpoLido = await req.json();
  const parsed = schemaEdicao.safeParse(corpoLido);
  if (!parsed.success) {
    return erroDeValidacao(parsed.error);
  }
  const d = parsed.data;
  // Duas pessoas na mesma conta: o que esta tela não mexeu fica como a outra pessoa deixou; o que as duas mudaram, pergunta
  const conferir = !!corpoLido?.antes && corpoLido.gravarPorCima !== true;
  const comparada = compararEdicao(corpoLido?.antes, d, camposDaConta(existente, await lerRateio(prisma, id)));
  if (conferir && comparada.conflitos.length) return NextResponse.json(corpoMudou(await quemEditouReceber(id), comparada.conflitos), { status: 409 });
  for (const campo of comparada.intocados) delete (d as Record<string, unknown>)[campo];
  // D-14: a baixa não tem data futura (como no Informar recebimento)
  if (d.status === "RECEBIDO" && baixaFutura(d.dataRecebimento)) return erroNoCampo("dataRecebimento", msgBaixaFutura("Data do recebimento"));
  // Caçada do financeiro FI-5: "2026-02-30" virava 02/03 calado na baixa pela edição (o Informar recebimento já recusava)
  if (d.dataRecebimento && !diaQueExiste(d.dataRecebimento)) return erroNoCampo("dataRecebimento", MSG_DATA_RECEBIMENTO);
  // Conciliada com o extrato do banco: só a descrição (e os anexos, pela rota deles), como no Conta Azul
  const travadaConciliada = motivoEdicaoConciliada(await contaConciliada(empresaId, "receber", id), d);
  if (travadaConciliada) return NextResponse.json({ erro: travadaConciliada }, { status: 409 });
  const regra = { ...existente, notas: existente.notasFiscais, renegociacao: await ehRenegociacao(prisma, existente), semCliente: !existente.clienteId };
  const mudaStatus = d.status !== undefined && d.status !== existente.status;
  // Caçada do financeiro FI-1: pela edição o status só muda para Recebido (a baixa) e Cancelado. Perda, reabrir,
  // renegociar e parcelar têm rota própria (com a permissão, o estorno e os campos de cada uma); antes, um PUT com
  // {"status":"PERDA"} ou {"status":"A_RECEBER"} numa recebida passava direto
  if (mudaStatus && d.status !== "RECEBIDO" && d.status !== "CANCELADO") {
    return NextResponse.json({ erro: MSG_STATUS_PELA_ACAO }, { status: 400 });
  }

  // Baixa e cancelamento repetidos (duplo clique, outra aba) são recusados com o motivo
  if (d.status === "RECEBIDO") {
    const m = motivoNaoReceber(regra);
    if (m) return NextResponse.json({ erro: m }, { status: 409 });
  }
  if (d.status === "CANCELADO") {
    const m = motivoNaoCancelar(regra);
    if (m) return NextResponse.json({ erro: m }, { status: 409 });
    if (!d.motivoCancelamento || d.motivoCancelamento.length < 3) return NextResponse.json({ erro: "Informe o motivo do cancelamento." }, { status: 400 });
  }
  // Caçada do financeiro FI-4: a baixa registra o saldo de ANTES; com o valor trocado no mesmo PUT a conta ficava
  // "Recebido" com saldo (R$ 1.000 recebido numa conta que passou a R$ 1.500). Primeiro o valor, depois a baixa
  if (d.status === "RECEBIDO" && mudaStatus && d.valor !== undefined && Number(d.valor) !== Number(existente.valor)) {
    return NextResponse.json({ erro: MSG_VALOR_E_BAIXA }, { status: 409 });
  }
  // Valor e vencimento travados (recebida/cancelada, boleto emitido, nota fiscal emitida)
  const travas = travasDaConta(regra);
  if (d.valor !== undefined && Number(d.valor) !== Number(existente.valor) && travas.valor) return NextResponse.json({ erro: travas.valor }, { status: 409 });
  if (d.dataVencimento && travas.vencimento && (!existente.dataVencimento || chaveDiaCivil(existente.dataVencimento) !== d.dataVencimento.slice(0, 10)))
    return NextResponse.json({ erro: travas.vencimento }, { status: 409 });

  // Recebida: a conta e a forma são as da baixa (o dinheiro já entrou lá)
  const trocaConta = d.contaBancariaId !== undefined && (d.contaBancariaId || null) !== existente.contaBancariaId;
  const trocaForma = d.formaPagamento !== undefined && (d.formaPagamento ?? null) !== existente.formaPagamento;
  const daBaixa = travaDaBaixa(existente);
  if (daBaixa && (trocaConta || trocaForma)) return erroNoCampo(trocaConta ? "contaBancariaId" : "formaPagamento", daBaixa, 409);

  // Cliente: só na conta manual sem boleto/nota; precisa ser da empresa
  let novoCliente: { id: string; cpfCnpj: string | null } | null = null;
  let escolhaCliente: Extract<Awaited<ReturnType<typeof prepararEscolha>>, { ok: true }> | null = null;
  if (d.clienteId && d.clienteId !== existente.clienteId) {
    const m = motivoNaoTrocarCliente(regra);
    if (m) return NextResponse.json({ erro: m }, { status: 409 });
    // Cadastro único, fase 2: trocar para quem ainda não é Cliente confere aqui (sem gravar) e marca a etiqueta
    // Cliente depois das demais conferências, logo antes de gravar
    const p = await prepararEscolha(session.user!, "cliente", d.clienteId, "clienteId");
    if (!p.ok) return p.resposta;
    escolhaCliente = p;
    if (!p.marca || p.paraConferir) {
      novoCliente = await prisma.cliente.findFirst({ where: { id: p.paraConferir ?? d.clienteId, empresaId }, select: { id: true, cpfCnpj: true } });
      if (!novoCliente) return NextResponse.json({ erro: "Cliente: opção inválida. Escolha de novo." }, { status: 400 });
    }
  }

  // Vínculos por ID, da empresa; escolha NOVA precisa estar ativa (manter a atual é aceito)
  let categoria: Awaited<ReturnType<typeof categoriaParaGravar>>;
  let centro: Awaited<ReturnType<typeof centroCustoParaGravar>>;
  let contaBancaria: Awaited<ReturnType<typeof contaBancariaParaGravar>>;
  try {
    categoria = await categoriaParaGravar(d.categoriaId, empresaId, existente.categoriaId, "RECEITA");
    centro = await centroCustoParaGravar(d.centroCustoId, empresaId, existente.centroCustoId);
    contaBancaria = await contaBancariaParaGravar(d.contaBancariaId, empresaId, existente.contaBancariaId);
  } catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }

  // Rateio (PR 3). Mudar o rateio segue a regra da categoria: a conta parcelada (o lançamento) já foi recusada acima
  const rateioAtual = await lerRateio(prisma, id);
  const valorFinal = d.valor !== undefined ? Number(d.valor) : Number(existente.valor);
  /** As linhas que a conta passa a ter; null = o rateio não muda */
  let linhasNovas: LinhaRateio[] | null = null;
  if (d.rateio) {
    try {
      const r = await conferirRateio(empresaId, valorFinal, d.rateio, {
        categorias: [...rateioAtual.map((l) => l.categoriaId), ...(existente.categoriaId ? [existente.categoriaId] : [])],
        centros: [...rateioAtual.flatMap((l) => l.centros.map((c) => c.centroCustoId)), ...(existente.centroCustoId ? [existente.centroCustoId] : [])],
      });
      linhasNovas = r.linhas;
      categoria = { categoriaId: r.categoriaId, nome: r.categoria };
      centro = { centroCustoId: r.centroCustoId };
    } catch (e) {
      if (e instanceof ErroRateio) return erroNoCampo("rateio", e.message);
      throw e;
    }
  } else if (d.rateio === null) {
    if (rateioAtual.length) linhasNovas = [];
  } else if (temRateio(rateioAtual)) {
    const trocaCategoria = categoria.categoriaId !== undefined && categoria.categoriaId !== existente.categoriaId;
    const trocaCentro = centro.centroCustoId !== undefined && centro.centroCustoId !== existente.centroCustoId;
    if (trocaCategoria || trocaCentro) return erroNoCampo("rateio", "Conta com rateio: mude a categoria e o centro de custo nas linhas do rateio (ou desligue o rateio).", 409);
    if (valorFinal !== Number(existente.valor)) {
      const novas = distribuirRateio(rateioAtual, valorFinal);
      const motivo = motivoRateioInvalido(valorFinal, novas);
      if (motivo) return erroNoCampo("valor", `O valor novo não dá para dividir no rateio: ${motivo}`);
      const p = await camposDoPrincipal(prisma, novas);
      linhasNovas = novas;
      categoria = { categoriaId: p.categoriaId, nome: p.categoria };
      centro = { centroCustoId: p.centroCustoId };
    }
  }

  const dataRecebimento =
    d.status === "RECEBIDO"
      ? (d.dataRecebimento ? new Date(d.dataRecebimento) : new Date())
      : d.dataRecebimento === null
        ? null
        : undefined;
  // Conta bancária escolhida → o nome dela vai para `banco` (texto, histórico e filtro da lista)
  const banco = contaBancaria.contaBancariaId !== undefined
    ? (contaBancaria.contaBancariaId ? contaBancaria.banco : d.banco === undefined ? null : d.banco || null)
    : d.banco === undefined ? undefined : d.banco || null;

  // Cadastro único, fase 2: tudo conferido; o cadastro ganha a etiqueta Cliente e a conta grava o cliente dele
  if (escolhaCliente?.marca) {
    const g = await escolhaCliente.gravar();
    if (!g.ok) return g.resposta;
    novoCliente = await prisma.cliente.findFirst({ where: { id: g.id ?? "", empresaId }, select: { id: true, cpfCnpj: true } });
    if (!novoCliente) return NextResponse.json({ erro: "Cliente inválido. Escolha outro." }, { status: 400 });
  }
  // Baixa total: o saldo que falta, com a conta trancada (dois cliques não recebem 2×); grava o
  // recebimento, o evento e quita a medição de origem
  const recebendo = mudaStatus && d.status === "RECEBIDO";
  const novoVencimento = d.dataVencimento ? new Date(d.dataVencimento) : d.dataVencimento === null && !travas.vencimento ? null : undefined;
  // auditoria 05/12, F3: vencimento trocado → A_RECEBER/ATRASADO acompanha a data nova (como em contas a pagar)
  const status = recebendo ? undefined
    : novoVencimento !== undefined ? statusReceberPeloVencimento(d.status ?? existente.status, novoVencimento) : d.status;
  if (recebendo) {
    try {
      const r = await prisma.$transaction((tx) => registrarRecebimento(tx, {
        empresaId, contaId: id, data: dataRecebimento!, formaPagamento: d.formaPagamento ?? null,
        contaBancariaId: contaBancaria.contaBancariaId !== undefined ? contaBancaria.contaBancariaId : existente.contaBancariaId,
        origem: "MANUAL", observacao: d.comentario || null, usuarioId,
      }), { timeout: 20_000 });
      agendarPush(() => notificarRecebimento(empresaId, r.recebimentoId));
    } catch (e) {
      if (e instanceof ErroConta) return NextResponse.json(corpoErroConta(e), { status: e.status });
      throw e;
    }
  }
  // Repetir lançamento (PR 4): a ocorrência com alcance "proximas" leva a mesma mudança às seguintes em aberto
  const origemRepeticao = d.alcance === "proximas" && existente.recorrenciaId && existente.recorrenciaNumero != null
    ? { numero: existente.numero, recorrenciaId: existente.recorrenciaId, recorrenciaNumero: existente.recorrenciaNumero }
    : null;
  let proximas = 0;
  // Corrida (dois cliques ao mesmo tempo): só UM pedido cancela. Com alcance, as seguintes em aberto saem na mesma transação
  if (mudaStatus && d.status === "CANCELADO") {
    const virou = await prisma.$transaction((tx) => comMesAberto(tx, empresaId, { receber: { id } }, async () => {
      const r = await tx.contaReceber.updateMany({
        where: { id, empresaId, excluidaEm: null, status: { notIn: ["RECEBIDO", "CANCELADO", "PARCELADO", "PERDA", "RENEGOCIADO"] }, valorRecebido: 0 },
        data: { status: d.status },
      });
      if (r.count && origemRepeticao) proximas = await cancelarProximas(tx, { empresaId, usuarioId, origem: origemRepeticao, motivo: d.motivoCancelamento! });
      return r;
    }));
    if (!virou.count) return NextResponse.json({ erro: "Esta conta já está cancelada (ou mudou). Atualize a tela." }, { status: 409 });
  }

  /** Só o que mudou nesta conta vai junto (nunca as datas, o cliente ou o NSU) */
  const mudancas: MudancasDaOcorrencia = {};
  if (origemRepeticao && !mudaStatus) {
    if (d.descricao !== undefined && d.descricao !== existente.descricao) mudancas.descricao = d.descricao;
    if (d.valor !== undefined && Number(d.valor) !== Number(existente.valor)) mudancas.valor = Number(d.valor);
    if (d.formaPagamento !== undefined && (d.formaPagamento ?? null) !== existente.formaPagamento) mudancas.formaPagamento = d.formaPagamento ?? null;
    if (d.observacao !== undefined && (d.observacao || null) !== existente.observacao) mudancas.observacao = d.observacao || null;
    if (d.codigoReferencia !== undefined && (d.codigoReferencia || null) !== existente.codigoReferencia) mudancas.codigoReferencia = d.codigoReferencia || null;
    if (contaBancaria.contaBancariaId !== undefined && contaBancaria.contaBancariaId !== existente.contaBancariaId) {
      mudancas.contaBancariaId = contaBancaria.contaBancariaId;
      mudancas.banco = banco ?? null;
    }
    if (d.rateio !== undefined && linhasNovas) mudancas.rateio = linhasNovas;
    if (d.rateio === undefined || d.rateio === null) {
      if (categoria.categoriaId !== undefined && (d.rateio === null || categoria.categoriaId !== existente.categoriaId)) {
        mudancas.categoriaId = categoria.categoriaId;
        mudancas.categoria = categoria.nome ?? null;
      }
      if (centro.centroCustoId !== undefined && (d.rateio === null || centro.centroCustoId !== existente.centroCustoId)) mudancas.centroCustoId = centro.centroCustoId;
    }
  }

  // A conta e as linhas do rateio na MESMA transação (e, com alcance, as próximas em aberto)
  const evento = (tipo: string, detalhe: string | null, db?: Prisma.TransactionClient) => registrarEventoCR({ empresaId, contaReceberId: id, tipo, detalhe, usuarioId }, db);
  const resumo = (c: Omit<typeof existente, "notasFiscais">) => ({
    cliente: c.cliente ? nomeExibido(c.cliente) : null, descricao: c.descricao, valor: Number(c.valor), dataVencimento: c.dataVencimento ? chaveDiaCivil(c.dataVencimento) : null,
    formaPagamento: c.formaPagamento ? LABELS_FORMA_PAGAMENTO[c.formaPagamento] : null,
    categoria: c.categoriaFinanceira?.nome ?? c.categoria ?? null, centroCusto: c.centroCusto?.nome ?? null,
    contaBancaria: c.contaBancaria?.nome ?? c.banco ?? null, observacao: c.observacao ?? null,
    dataCompetencia: c.dataCompetencia ? chaveDiaCivil(c.dataCompetencia) : null, codigoReferencia: c.codigoReferencia ?? null, nsu: c.nsu ?? null,
    previsaoRecebimento: c.previsaoRecebimento ? chaveDiaCivil(c.previsaoRecebimento) : null,
  });
  const gravar = () => prisma.$transaction((tx) => comMesAberto(tx, empresaId, { receber: { id } }, async () => {
    if (conferir && !mudaStatus) {
      // Travada: se outra gravação entrou depois da leitura lá em cima, esta não passa por cima dela
      await tx.$executeRaw`SELECT id FROM contas_receber WHERE id = ${id} FOR UPDATE`;
      const agora = await tx.contaReceber.findUniqueOrThrow({ where: { id }, select: { atualizadoEm: true } });
      if (agora.atualizadoEm.getTime() !== existente.atualizadoEm.getTime()) throw new ErroMudouAgora();
    }
    const a = await tx.contaReceber.update({
      where: { id },
      data: {
        // A baixa já gravou status/data (registrarRecebimento)
        status,
        descricao: d.descricao ?? undefined,
        // Sem categoriaId no corpo, nada muda (inclusive o texto antigo de contas ainda sem categoria ligada)
        categoriaId: categoria.categoriaId,
        categoria: categoria.categoriaId === undefined ? undefined : categoria.nome,
        centroCustoId: centro.centroCustoId,
        contaBancariaId: contaBancaria.contaBancariaId,
        valor: d.valor ?? undefined,
        formaPagamento: d.formaPagamento === undefined ? undefined : d.formaPagamento,
        banco,
        observacao: d.observacao === undefined ? undefined : d.observacao || null,
        dataVencimento: novoVencimento,
        ...vencimentoOriginalAoTrocar(existente, novoVencimento),
        dataRecebimento: recebendo ? undefined : dataRecebimento,
        dataCompetencia: d.dataCompetencia === undefined ? undefined : d.dataCompetencia ? new Date(d.dataCompetencia.slice(0, 10)) : null,
        codigoReferencia: d.codigoReferencia === undefined ? undefined : d.codigoReferencia || null,
        nsu: d.nsu === undefined ? undefined : d.nsu || null,
        // PR 6: a previsão só é guardada (o status e o vencimento não mudam por ela)
        previsaoRecebimento: d.previsaoRecebimento === undefined ? undefined : d.previsaoRecebimento ? new Date(d.previsaoRecebimento.slice(0, 10)) : null,
        ...(novoCliente && { clienteId: novoCliente.id, clienteCnpj: novoCliente.cpfCnpj }),
        ...(mudaStatus && d.status === "CANCELADO" && { canceladaEm: new Date(), motivoCancelamento: d.motivoCancelamento }),
      },
      include: {
        cliente: { select: { nome: true, nomeFantasia: true } },
        categoriaFinanceira: { select: { nome: true } }, centroCusto: { select: { nome: true } }, contaBancaria: { select: { nome: true } },
      },
    });
    if (linhasNovas) await gravarRateio(tx, { empresaId, contaId: id, linhas: linhasNovas });
    if (origemRepeticao && !mudaStatus) proximas = (await aplicarNasProximas(tx, { empresaId, usuarioId, origem: origemRepeticao, mudancas })).length;
    // Linha do tempo: o que mudou na edição (a baixa grava o dela), na mesma transação
    if (!mudaStatus || (d.status !== "RECEBIDO" && d.status !== "CANCELADO")) {
      let texto = descreverAlteracoes(resumo(existente), resumo(a));
      if (linhasNovas && d.rateio !== undefined) {
        const [antes, depois] = [textoRateio(rateioAtual), textoRateio(linhasNovas)];
        const rateio = antes !== depois ? `Rateio: ${antes} → ${depois}` : JSON.stringify(rateioAtual) !== JSON.stringify(linhasNovas) ? "Rateio alterado" : "";
        texto = [texto, rateio].filter(Boolean).join("; ");
      }
      if (texto) await evento("EDITADA", texto, tx);
    }
    return a;
  }), { timeout: 60_000 });
  let atualizada: Awaited<ReturnType<typeof gravar>>;
  try { atualizada = await gravar(); } catch (e) {
    if (e instanceof ErroMudouAgora) return NextResponse.json(corpoMudou(await quemEditouReceber(id, existente.atualizadoEm)), { status: 409 });
    throw e;
  }

  // Linha do tempo: o cancelamento
  if (mudaStatus && d.status === "CANCELADO") {
    await evento("CANCELADA", d.motivoCancelamento!);
  }
  // Confirmação de pagamento por e-mail (a função verifica toggle + preferência do cliente)
  if (recebendo) await confirmarQuitadas([id]);

  const { categoriaFinanceira: _c, centroCusto: _cc, contaBancaria: _cb, cliente: _cl, ...corpo } = atualizada;
  // Com alcance: quantas das próximas mudaram junto
  return NextResponse.json(origemRepeticao ? { ...corpo, proximas } : corpo);
}

/**
 * Excluir = exclusão LÓGICA, só para conta MANUAL sem nota fiscal, a avulsa ou a parcelada inteira (conta de medição, orçamento ou
 * contrato, ou com nota emitida, se cancela). A conta sai das listas e dos totais (fica CANCELADA com
 * `excluidaEm`); o registro e o histórico permanecem.
 */
export async function DELETE(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const empresaId = guard.session.user!.empresaId;

  const conta = await prisma.contaReceber.findFirst({ where: { id, empresaId }, include: { notasFiscais: { select: { status: true } }, notasProduto: { select: { status: true } } } });
  if (!conta) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  const corpo = await req.json().catch(() => null), { alcance, erro } = lerAlcanceExclusao(corpo);
  if (erro !== undefined) return NextResponse.json({ erro, campo: "alcance" }, { status: 400 });
  // O lançamento parcelado sai inteiro, com todas as parcelas, e pede o motivo. O que se repete, com "esta e as próximas"
  // ou "todas", também: a ocorrência com baixa, conciliação ou nota fica (`ficaram`)
  if (conta.status === "PARCELADO" || alcance !== "esta") {
    const lido = lerMotivoExclusao(corpo);
    if (lido.erro !== undefined) return NextResponse.json({ erro: lido.erro, campo: "motivo" }, { status: 400 });
    const p = { empresaId, id, motivo: lido.motivo, usuarioId: guard.session.user!.id ?? null };
    return comRecusaDaConta(async () => NextResponse.json({ ok: true, ...(alcance === "esta" ? await excluirLancamentoReceber(p) : await excluirComAlcance({ ...p, lado: "receber", alcance })) }));
  }
  const motivo = motivoNaoExcluir({ ...conta, notas: [...conta.notasFiscais, ...conta.notasProduto], renegociacao: await ehRenegociacao(prisma, conta) });
  if (motivo) return NextResponse.json({ erro: motivo }, { status: 409 });
  const justificativa = typeof corpo?.motivo === "string" ? corpo.motivo.trim().slice(0, 500) : "";

  // Só exclui se ainda não foi excluída (dois cliques: o segundo não grava outro evento)
  try {
    await prisma.$transaction((tx) => excluirContaReceber(tx, { empresaId, conta, justificativa, usuarioId: guard.session.user!.id }));
  } catch (e) {
    if (e instanceof ErroConta) return NextResponse.json(corpoErroConta(e), { status: e.status });
    throw e;
  }
  return NextResponse.json({ ok: true });
}
