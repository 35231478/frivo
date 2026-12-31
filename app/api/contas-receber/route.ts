import { NextRequest, NextResponse } from "next/server";
import { prepararEscolha } from "@/lib/clientes/escolha-server";
import { erroDeValidacao, erroNoCampo } from "@/lib/forms/erros-server";
import { prisma } from "@/lib/prisma";
import { categoriaParaGravar, centroCustoParaGravar, contaBancariaParaGravar, respostaRefEmpresa } from "@/lib/ref-empresa";
import { registrarEventoCR } from "@/lib/financeiro/conta-receber-server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { comDocumento } from "@/lib/importacoes/vincular-server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { diaDoCalendario, temCentavo } from "@/lib/validations";
import { MSG_VALOR_ALTO, VALOR_MAX } from "@/lib/valor-minimo";
import { proximoNumeroContaReceber } from "@/lib/financeiro-server";
import { ErroConta, corpoErroConta, parcelarConta, planoSchema, registrarRecebimento } from "@/lib/financeiro/parcelas-server";
import { ErroRateio, conferirRateio, gravarRateio, rateioSchema, type RateioConferido } from "@/lib/financeiro/rateio-receber-server";
import { criarRepeticao, motivoRepeticao, regraDaEntrada, repeticaoSchema } from "@/lib/financeiro/recorrencia-receber-server";
import { criarReceita, dadosDaReceita, DETALHE_LANCAMENTO_MANUAL, type EntradaReceita } from "@/lib/financeiro/nova-receita-server";
import { motivoBaixaAoLancar } from "@/lib/financeiro/baixa-ao-lancar";
import { conferirRetencaoAvulsa, retencaoAvulsaSchema, type CamposRetencaoAvulsa } from "@/lib/financeiro/retencao-avulsa";
import { comRecusaDaConta } from "@/lib/financeiro/resposta-conta";
import { exigirMesAberto, mesesFechadosVistosSchema } from "@/lib/financeiro/mes-fechado-server";
import { confirmarQuitadas } from "@/lib/financeiro/confirmacao-pagamento";

const schema = z.object({
  /** `semCliente`: a receita lançada pela conciliação bancária, onde o cliente é opcional (como no Conta Azul) */
  clienteId: z.string().optional().nullable(),
  semCliente: z.boolean().optional(),
  descricao: z.string().min(1, "Informe a descrição."),
  // Categoria financeira pelo ID (o nome não é mais aceito: renomear a categoria desligava as contas)
  categoriaId: z.string().optional().nullable(),
  valor: z.preprocess((v) => (v === "" || v == null ? undefined : Number(v)), z.number().positive("Informe um valor maior que zero.").max(VALOR_MAX, MSG_VALOR_ALTO).refine(temCentavo, "Informe um valor maior que zero.")),
  dataVencimento: z.string().refine(diaDoCalendario, "Data de vencimento inválida. Confira o dia, o mês e o ano.").optional().nullable(),
  /** Nova receita: a data de competência (o mês a que a receita pertence), o código de referência e o NSU */
  dataCompetencia: z.string().regex(/^\d{4}-\d{2}-\d{2}/, "Data de competência inválida. Confira o dia, o mês e o ano.").refine(diaDoCalendario, "Data de competência inválida. Confira o dia, o mês e o ano.").optional().nullable(),
  codigoReferencia: z.string().trim().max(60, "O código de referência vai até 60 caracteres").optional().nullable(),
  nsu: z.string().trim().max(40, "O NSU vai até 40 caracteres").optional().nullable(),
  formaPagamento: z.enum(["BOLETO", "PIX", "TRANSFERENCIA", "DINHEIRO", "CARTAO", "CHEQUE"]).optional().nullable(),
  banco: z.string().optional().nullable(),
  observacao: z.string().max(2000).optional().nullable(),
  centroCustoId: z.string().optional().nullable(),
  contaBancariaId: z.string().optional().nullable(),
  /** Já nasce parcelada (2+ parcelas: vencimento + valor; a soma tem que ser o valor) */
  parcelas: planoSchema.optional().nullable(),
  /**
   * Rateio (PR 3): a conta dividida entre categorias (e cada linha entre centros). Com ele, a categoria e o centro
   * da conta são os da maior linha; categoriaId e centroCustoId do corpo não valem.
   */
  rateio: rateioSchema.optional().nullable(),
  /**
   * Repetir lançamento (PR 4): a regra, sempre com fim (de 2 a 120 ocorrências). Não se combina com as parcelas. Cada
   * ocorrência é uma conta independente, com o valor do lançamento (o de cada ocorrência) e a competência dela.
   */
  repeticao: repeticaoSchema.optional().nullable(),
  /**
   * Retenções na fonte (receita avulsa): as alíquotas marcadas e o valor da nota. Com elas, `valor` é o líquido (o que a
   * conta cobra), conferido no centavo. Não se combina com a repetição.
   */
  retencao: retencaoAvulsaSchema.optional().nullable(),
  /** "Recebido", como no Conta Azul: o dia do recebimento do valor inteiro, gravado junto com a conta (só à vista) */
  baixaEm: z.string().refine(diaDoCalendario, "Data do recebimento inválida. Confira o dia, o mês e o ano.").optional().nullable(),
  /** Os meses fechados ("AAAA-MM") que o aviso da tela mostrou: o lançamento entra neles. Sem isto, a competência fechada recusa */
  mesesFechadosVistos: mesesFechadosVistosSchema,
});

export async function POST(req: NextRequest) {
  return comRecusaDaConta(() => lancar(req));
}

async function lancar(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  // Salvo a partir de um documento de Importações (documentoImportadoId): o arquivo vira o anexo da conta
  return comDocumento(req, "RECEITA", guard.session.user, () => criarConta(req, guard));
}

/** A categoria, o centro e a conta bancária (ou o rateio) são da empresa e estão ativos? Lança a recusa de cada um */
async function conferirReferencias(empresaId: string, d: z.infer<typeof schema>) {
  const rateio: RateioConferido | null = d.rateio ? await conferirRateio(empresaId, d.valor, d.rateio) : null;
  const [categoria, centro, contaBancaria] = await Promise.all([
    rateio ? { categoriaId: rateio.categoriaId, nome: rateio.categoria } : categoriaParaGravar(d.categoriaId, empresaId, null, "RECEITA"),
    rateio ? { centroCustoId: rateio.centroCustoId } : centroCustoParaGravar(d.centroCustoId, empresaId),
    contaBancariaParaGravar(d.contaBancariaId, empresaId),
  ]);
  return { rateio, categoria, centro, contaBancaria };
}

async function criarConta(req: NextRequest, guard: Extract<Awaited<ReturnType<typeof exigirPermissao>>, { session: unknown }>) {
  const empresaId = guard.session.user.empresaId;

  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) return erroDeValidacao(parsed.error);
  const d = parsed.data;
  if (d.repeticao && (d.parcelas?.length ?? 0) > 1) return erroNoCampo("repeticao", "Repetir lançamento e parcelamento não se combinam: escolha um dos dois.");
  if (d.repeticao && d.retencao) return erroNoCampo("retencao", "Repetir lançamento e retenção na fonte não se combinam: para cobrança recorrente, use o contrato.");
  let retencao: CamposRetencaoAvulsa | null = null;
  if (d.retencao) {
    const r = conferirRetencaoAvulsa(d.retencao, d.valor);
    if ("erro" in r) return erroNoCampo("retencao", r.erro);
    retencao = r.campos;
  }
  const regra = d.repeticao ? regraDaEntrada(d.repeticao, d.dataCompetencia) : null;
  if (regra) {
    const motivo = motivoRepeticao(regra, d.descricao, d.valor);
    if (motivo) return erroNoCampo("repeticao", motivo);
  }

  if (!d.clienteId && (!d.semCliente || regra)) return erroNoCampo("clienteId", "Escolha o cliente.");
  // Cadastro único, fase 2: quem ainda não é Cliente é conferido aqui (permissão no servidor, sem gravar); a etiqueta
  // Cliente só é marcada depois das demais conferências, logo antes de gravar a conta
  // As outras conferências (só leitura) saem junto com a do cliente; o que elas recusarem é respondido depois da dele
  const referencias = conferirReferencias(empresaId, d).then((ok) => ({ ok }), (erro: unknown) => ({ erro }));
  const escolha = await prepararEscolha(guard.session.user, "cliente", d.clienteId, "clienteId");
  if (!escolha.ok) return escolha.resposta;
  let cliente = !d.clienteId ? null : escolha.paraConferir || !escolha.marca
    ? await prisma.cliente.findFirst({ where: { id: escolha.paraConferir ?? d.clienteId, empresaId }, select: { cpfCnpj: true } })
    : { cpfCnpj: null };
  if (d.clienteId && !cliente) return NextResponse.json({ erro: "Cliente não encontrado. Atualize a página." }, { status: 404 });

  const conferidas = await referencias;
  if ("erro" in conferidas) {
    const e = conferidas.erro;
    if (e instanceof ErroRateio) return erroNoCampo("rateio", e.message);
    const r = respostaRefEmpresa(e); if (r) return r; throw e;
  }
  const { rateio, categoria, centro, contaBancaria } = conferidas.ok;
  // Tudo conferido: o cadastro ganha a etiqueta Cliente (com a linha no Histórico) e a conta grava o cliente dele
  if (escolha.marca) {
    const g = await escolha.gravar();
    if (!g.ok) return g.resposta;
    d.clienteId = g.id ?? "";
    cliente = await prisma.cliente.findFirst({ where: { id: d.clienteId, empresaId }, select: { cpfCnpj: true } });
    if (!cliente) return NextResponse.json({ erro: "Cliente não encontrado. Atualize a página." }, { status: 404 });
  }

  if (d.baixaEm) {
    const m = motivoBaixaAoLancar("receber", { dia: d.baixaEm, contaBancariaId: contaBancaria.contaBancariaId, parcelado: (d.parcelas?.length ?? 0) > 1, repetindo: !!regra });
    if (m) return erroNoCampo(m.campo, m.erro);
  }
  /** "Recebido": o recebimento do valor inteiro, na mesma transação da conta */
  const receberAoLancar = (tx: Prisma.TransactionClient, contaId: string) => registrarRecebimento(tx, {
    empresaId, contaId, valor: d.valor, data: new Date(d.baixaEm!.slice(0, 10)), formaPagamento: d.formaPagamento ?? null,
    contaBancariaId: contaBancaria.contaBancariaId ?? null, origem: "MANUAL", usuarioId: guard.session.user.id,
  });
  /** O mesmo aviso ao cliente do Informar recebimento */
  const avisarRecebida = async (contaId: string) => {
    if (d.baixaEm) await confirmarQuitadas([contaId]);
  };

  if (regra) {
    // Repetir: a regra e TODAS as ocorrências de uma vez, na mesma transação (ou tudo, ou nada)
    const r = await prisma.$transaction((tx) => criarRepeticao(tx, {
      empresaId, usuarioId: guard.session.user.id, regra, rateio: rateio?.linhas ?? null, mesesAceitos: d.mesesFechadosVistos,
      dados: {
        clienteId: d.clienteId!, clienteCnpj: cliente?.cpfCnpj ?? null, descricao: d.descricao, valor: d.valor,
        categoriaId: categoria.categoriaId ?? null, categoria: categoria.nome ?? null, centroCustoId: centro.centroCustoId ?? null,
        contaBancariaId: contaBancaria.contaBancariaId ?? null, banco: contaBancaria.banco ?? (d.banco || null),
        formaPagamento: d.formaPagamento || null, codigoReferencia: d.codigoReferencia || null, observacao: d.observacao || null, nsu: d.nsu || null,
      },
    }), { timeout: 60_000 });
    return NextResponse.json({
      recorrenciaId: r.recorrencia.id, ocorrencias: r.contas.length,
      contas: r.contas.map((c) => ({ id: c.id, numero: c.numero, recorrenciaNumero: c.recorrenciaNumero })),
    }, { status: 201 });
  }

  const parcelado = (d.parcelas?.length ?? 0) > 1;
  const entrada: EntradaReceita = {
    clienteId: d.clienteId || null,
    clienteCnpj: cliente?.cpfCnpj ?? null,
    descricao: d.descricao,
    categoriaId: categoria.categoriaId ?? null,
    categoria: categoria.nome ?? null,
    valor: d.valor,
    // Parcelada: o vencimento do lançamento é o da 1ª parcela
    dataVencimento: parcelado ? new Date(d.parcelas![0].vencimento) : d.dataVencimento ? new Date(d.dataVencimento) : null,
    formaPagamento: d.formaPagamento || null,
    banco: contaBancaria.banco ?? (d.banco || null),
    centroCustoId: centro.centroCustoId ?? null,
    contaBancariaId: contaBancaria.contaBancariaId ?? null,
    observacao: d.observacao || null,
    dataCompetencia: d.dataCompetencia ? new Date(d.dataCompetencia.slice(0, 10)) : null,
    codigoReferencia: d.codigoReferencia || null,
    nsu: d.nsu || null,
    retencao,
  };
  if (!parcelado && !rateio) {
    // À vista, sem rateio: o caminho único da Nova receita (o mesmo da importação por planilha)
    const conta = await prisma.$transaction(async (tx) => {
      const c = await criarReceita(tx, { empresaId, usuarioId: guard.session.user.id, entrada, mesesAceitos: d.mesesFechadosVistos });
      if (d.baixaEm) await receberAoLancar(tx, c.id);
      return c;
    }, { timeout: 20_000 });
    await avisarRecebida(conta.id);
    return NextResponse.json(conta, { status: 201 });
  }
  const numero = await proximoNumeroContaReceber(empresaId);
  const dados = dadosDaReceita(empresaId, numero, entrada);
  if (!parcelado) {
    // Com rateio: a conta e as linhas na MESMA transação
    const conta = await prisma.$transaction(async (tx) => {
      await exigirMesAberto(tx, empresaId, [dados.dataCompetencia ?? dados.dataVencimento], d.mesesFechadosVistos);
      const c = await tx.contaReceber.create({ data: dados });
      await gravarRateio(tx, { empresaId, contaId: c.id, linhas: rateio!.linhas });
      await registrarEventoCR({ empresaId, contaReceberId: c.id, tipo: "CRIADA", detalhe: DETALHE_LANCAMENTO_MANUAL, usuarioId: guard.session.user.id }, tx);
      if (d.baixaEm) await receberAoLancar(tx, c.id);
      return c;
    }, { timeout: 20_000 });
    await avisarRecebida(conta.id);
    return NextResponse.json(conta, { status: 201 });
  }
  // Nasce parcelada: a conta (o lançamento) e as parcelas na MESMA transação — ou tudo, ou nada. Com rateio, ele é
  // gravado no lançamento antes de parcelar, e cada parcela recebe o dela (parcelarConta)
  try {
    const r = await prisma.$transaction(async (tx) => {
      await exigirMesAberto(tx, empresaId, [dados.dataCompetencia ?? dados.dataVencimento], d.mesesFechadosVistos);
      const conta = await tx.contaReceber.create({ data: dados });
      if (rateio) await gravarRateio(tx, { empresaId, contaId: conta.id, linhas: rateio.linhas });
      await registrarEventoCR({ empresaId, contaReceberId: conta.id, tipo: "CRIADA", detalhe: DETALHE_LANCAMENTO_MANUAL, usuarioId: guard.session.user.id }, tx);
      const parcelas = await parcelarConta(tx, { empresaId, contaId: conta.id, parcelas: d.parcelas!, usuarioId: guard.session.user.id });
      return { ...conta, parcelas: parcelas.map((x) => ({ id: x.id, numero: x.numero })) };
    }, { timeout: 20_000 });
    return NextResponse.json(r, { status: 201 });
  } catch (e) {
    if (e instanceof ErroConta) return NextResponse.json(corpoErroConta(e), { status: e.status });
    throw e;
  }
}
