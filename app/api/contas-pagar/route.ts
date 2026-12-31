import { SEM_DESPESA_EXCLUIDA } from "@/lib/financeiro/despesa-excluida";
import { z } from "zod";
import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { MSG_APROVACAO } from "@/lib/financeiro/aprovacao-pagamento";
import { exigeAprovacao } from "@/lib/financeiro/aprovacao-pagamento-server";
import { prisma } from "@/lib/prisma";
import { podeVerDadosPagamento, semDestinoDePagamento } from "@/lib/reembolso/pagamento";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { contaPagarSchema, diaDoCalendario } from "@/lib/validations";
import { comDocumento } from "@/lib/importacoes/vincular-server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { marcarFornecedorAoLancar } from "@/lib/clientes/perfis-server";
import { podePerfilFornecedor } from "@/lib/clientes/perfis";
import { pode } from "@/lib/permissoes";
import { proximoNumeroContaPagar } from "@/lib/financeiro-server";
import { erroNoCampo } from "@/lib/forms/erros-server";
import { ErroObraDaConta, obraParaGravar, registrarContaNaObra } from "@/lib/projetos/conta-obra-server";
import { categoriaParaGravar, centroCustoParaGravar, colaboradorParaGravar, contaBancariaParaGravar, fornecedorParaGravar, respostaRefEmpresa, validarRefEmpresa } from "@/lib/ref-empresa";
import { contaPadraoDaEmpresa } from "@/lib/financeiro/contas-bancarias-server";
import { boletoParaGravar } from "@/lib/financeiro/boleto-conta";
import { destinoComPix, lerChavePix } from "@/lib/financeiro/chave-pix";
import { chaveValida } from "@/lib/compras/nfe";
import { ehParcelado, motivoNaoParcelarDespesa, parcelasDaDespesa } from "@/lib/financeiro/nova-despesa";
import { dadosDaNovaDespesa } from "@/lib/financeiro/nova-despesa-server";
import { principalDoRateio, type LinhaRateio } from "@/lib/financeiro/rateio";
import { ErroRateio, rateioSchema, type RateioConferido } from "@/lib/financeiro/rateio-receber-server";
import { conferirRateioDespesa, gravarRateioPagar, rateioDasParcelas } from "@/lib/financeiro/rateio-pagar-server";
import { motivoRepeticao, regraDaEntrada, repeticaoSchema } from "@/lib/financeiro/recorrencia-receber-server";
import { criarRepeticaoPagar } from "@/lib/financeiro/conta-pagar-recorrencia-server";
import { condicoesDaFolha, recusaVirarFolha, semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { motivoBaixaAoLancar } from "@/lib/financeiro/baixa-ao-lancar";
import { registrarPagamentoPagar } from "@/lib/financeiro/pagamento-pagar-server";
import { comRecusaDaConta } from "@/lib/financeiro/resposta-conta";
import { exigirMesAberto, mesesFechadosVistosSchema } from "@/lib/financeiro/mes-fechado-server";
import { ligarManutencao, reservarManutencao } from "@/lib/veiculos/manutencao-financeiro-server";
import type { Prisma } from "@prisma/client";

/**
 * O corpo + o rateio (P3): a conta dividida entre categorias (e cada linha entre centros). Com ele, a categoria e o
 * centro da conta são os da maior linha; categoriaId e centroCustoId do corpo não valem.
 */
const schema = contaPagarSchema.extend({
  rateio: rateioSchema.optional().nullable(),
  /**
   * Repetir lançamento (P4): a regra do módulo comum, sempre com fim (de 2 a 120 ocorrências), a mesma do contas a
   * receber. Não se combina com as parcelas nem com o boleto. Cada ocorrência é uma conta independente, com o valor
   * do lançamento (o de cada ocorrência) e a competência dela.
   */
  repeticao: repeticaoSchema.optional().nullable(),
  /** Valor a confirmar (energia, água, cartão): só com a repetição; cada conta nasce "a confirmar" */
  valorEstimado: z.boolean().optional(),
  /** "Pago", como no Conta Azul: o dia do pagamento do valor inteiro, gravado junto com a conta (só à vista) */
  baixaEm: z.string().refine(diaDoCalendario, "Data do pagamento inválida. Confira o dia, o mês e o ano.").optional().nullable(),
  /** Os meses fechados ("AAAA-MM") que o aviso da tela mostrou: o lançamento entra neles. Sem isto, a competência fechada recusa */
  mesesFechadosVistos: mesesFechadosVistosSchema,
  /**
   * Frivo IA, Fase 2 (Ler documento): a chave da NF-e lida, gravada em cada conta (a nota parcelada leva a mesma chave
   * em todas as parcelas). Conferida pelo dígito verificador; não vai na repetição (uma nota não se repete).
   */
  chaveNfe: z.string().trim().optional().nullable(),
  /**
   * Cadastro único, fase 2 (22/12): a despesa para quem é só Cliente (o grupo "Outros cadastros" do seletor). Ao
   * salvar, o cadastro ganha a etiqueta Fornecedor (com a linha no Histórico) e a conta grava o fornecedor dele.
   */
  cadastroClienteId: z.string().trim().optional().nullable(),
  /** D-44: a manutenção de veículo que esta despesa paga ("Lançar no financeiro"). Uma conta por manutenção */
  veiculoManutencaoId: z.string().trim().max(50).optional().nullable(),
});

export async function GET() {
  const guard = await exigirPermissao("financeiro", "visualizar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user.empresaId;

  const { semFolha } = await condicoesDaFolha(empresaId);
  const contas = await prisma.contaPagar.findMany({
    where: { empresaId, ...SEM_DESPESA_EXCLUIDA, ...(semFolhaPara(guard.session.user) && { AND: [semFolha] }) },
    include: {
      pedidoCompra: { select: { numero: true } },
      categoriaFinanceira: { select: { id: true, nome: true, cor: true, ativo: true } },
      centroCusto: { select: { id: true, nome: true, ativo: true } },
      fornecedorCadastro: { select: { id: true, nome: true, documento: true, ativo: true } },
    },
    orderBy: [{ dataVencimento: "asc" }, { criadoEm: "desc" }],
    take: 300,
  });
  const podeVer = podeVerDadosPagamento(guard.session.user.permissoes, guard.session.user.role, await modulosDesligados(empresaId));
  return NextResponse.json(contas.map((c) => semDestinoDePagamento(c, podeVer)));
}

export async function POST(req: NextRequest) {
  return comRecusaDaConta(() => lancar(req));
}

async function lancar(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  // Salvo a partir de um documento de Importações (documentoImportadoId): o arquivo vira o anexo da conta
  return comDocumento(req, "DESPESA", guard.session.user, () => criarConta(req, guard));
}

async function criarConta(req: NextRequest, guard: Extract<Awaited<ReturnType<typeof exigirPermissao>>, { session: unknown }>) {
  const empresaId = guard.session.user.empresaId;

  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) return erroDeValidacao(parsed.error);
  const d = parsed.data;
  const folha = await recusaVirarFolha(guard.session.user, d);
  if (folha) return folha;

  const manutencaoId = d.veiculoManutencaoId || null;
  if (manutencaoId && !pode(guard.session.user.permissoes, "veiculos", "visualizar", guard.session.user.role)) {
    return NextResponse.json({ erro: "Seu perfil não vê veículos. Peça a permissão Veículos › Visualizar." }, { status: 403 });
  }
  /** Cria a conta com a manutenção reservada: as duas gravações na mesma transação */
  const daManutencao = async <T>(tx: Prisma.TransactionClient, criar: () => Promise<T>, idDaConta: (r: T) => string): Promise<T> => {
    if (manutencaoId) await reservarManutencao(tx, empresaId, manutencaoId);
    const r = await criar();
    if (manutencaoId) await ligarManutencao(tx, manutencaoId, idDaConta(r));
    return r;
  };

  // Fornecedor opcional, como no Conta Azul (pergunta 4): tarifa de banco, imposto. Ou o colaborador, nunca os dois
  if (d.fornecedorId && d.tecnicoId) return erroNoCampo("fornecedorId", "Escolha o fornecedor ou o colaborador, não os dois.");
  if (d.cadastroClienteId && (d.fornecedorId || d.tecnicoId)) return erroNoCampo("fornecedorId", "Escolha um cadastro só.");
  const chaveNfe = d.chaveNfe?.replace(/\D/g, "") || null;
  if (chaveNfe && !chaveValida(chaveNfe)) return erroNoCampo("chaveNfe", "Chave da NF-e inválida: confira os 44 dígitos.");
  const parcelado = ehParcelado(d.parcelas);
  if (d.repeticao && parcelado) return erroNoCampo("repeticao", "Repetir lançamento e parcelamento não se combinam: escolha um dos dois.");
  const regra = d.repeticao ? regraDaEntrada(d.repeticao, d.dataCompetencia) : null;
  if (regra) {
    const motivo = motivoRepeticao(regra, d.descricao, d.valorTotal);
    if (motivo) return erroNoCampo("repeticao", motivo);
  }
  if (parcelado) {
    const motivo = motivoNaoParcelarDespesa(d.valorTotal, d.parcelas!, d.boleto);
    if (motivo) return NextResponse.json({ erro: motivo }, { status: 400 });
  }

  const boleto = boletoParaGravar(d.boleto);
  if (!boleto.ok) return NextResponse.json({ erro: boleto.erro }, { status: 400 });
  // A chave Pix é de cada conta; a repetição não a leva (a regra não guarda)
  const pix = d.chavePix && !regra ? lerChavePix(d.chavePix) : null;
  if (pix && !pix.ok) return erroNoCampo("chavePix", pix.erro);

  let categoria: Awaited<ReturnType<typeof categoriaParaGravar>>;
  let fornecedor: Awaited<ReturnType<typeof fornecedorParaGravar>>;
  let centro: Awaited<ReturnType<typeof centroCustoParaGravar>>;
  let contaPagamento: Awaited<ReturnType<typeof contaBancariaParaGravar>>;
  let colaborador: Awaited<ReturnType<typeof colaboradorParaGravar>>;
  // Conta de pagamento: sem o campo no corpo, a conta padrão da empresa; "" ou null = nenhuma.
  // Lida antes do Promise.all: um await no meio dele deixaria a recusa do fornecedor sem quem a trate.
  const contaPedida = d.contaBancariaId === undefined ? await contaPadraoDaEmpresa(empresaId) : d.contaBancariaId;
  let rateio: RateioConferido | null = null;
  /** O rateio de cada conta que nasce (uma só, ou uma por parcela) */
  let rateios: LinhaRateio[][] = [];
  try {
    // SEG-19 (varredura de segurança 18/12): o pedido de compra da conta é da empresa (antes, o id de um pedido de
    // outra empresa era gravado e a conta aparecia como "do pedido" dele)
    await validarRefEmpresa("pedidoCompraInterno", d.pedidoCompraId, empresaId, "Pedido de compra");
    if (d.rateio) {
      rateio = await conferirRateioDespesa(empresaId, d.valorTotal, d.rateio);
      const r = parcelado ? rateioDasParcelas(rateio.linhas, d.parcelas!.map((p) => p.valor)) : { porParcela: [rateio.linhas] };
      if ("erro" in r) return erroNoCampo("rateio", r.erro);
      rateios = r.porParcela;
    }
    [categoria, fornecedor, centro, contaPagamento, colaborador] = await Promise.all([
      rateio ? { categoriaId: rateio.categoriaId, nome: rateio.categoria } : categoriaParaGravar(d.categoriaId, empresaId, null, "DESPESA"),
      fornecedorParaGravar(d.fornecedorId, empresaId),
      rateio ? { centroCustoId: rateio.centroCustoId } : centroCustoParaGravar(d.centroCustoId, empresaId),
      contaBancariaParaGravar(contaPedida, empresaId),
      colaboradorParaGravar(d.tecnicoId || null, empresaId),
    ]);
  } catch (e) {
    if (e instanceof ErroRateio) return erroNoCampo("rateio", e.message);
    const r = respostaRefEmpresa(e); if (r) return r; throw e;
  }
  // Projetos O-3: a obra da conta (o custo real da obra)
  let obra: { projetoId?: string | null } = {};
  try { obra = await obraParaGravar(d.projetoId, empresaId); }
  catch (e) { if (e instanceof ErroObraDaConta) return erroNoCampo("projetoId", e.message, e.status); throw e; }

  if (d.baixaEm) {
    const m = motivoBaixaAoLancar("pagar", { dia: d.baixaEm, contaBancariaId: contaPagamento.contaBancariaId, parcelado, repetindo: !!regra });
    if (m) return erroNoCampo(m.campo, m.erro);
    // Aprovar pagamento: a despesa que já nasce paga pularia a aprovação
    if (await exigeAprovacao(empresaId)) return erroNoCampo("baixaEm", MSG_APROVACAO.criarPaga, 409);
  }

  const quem = { usuarioId: guard.session.user.id!, usuarioNome: guard.session.user.name || "Usuário" };
  // Fase 2: quem é só Cliente ganha a etiqueta Fornecedor depois de todas as conferências, logo antes da conta. Lançar
  // despesa já exige Financeiro › Fluxo de caixa, a mesma permissão de marcar a etiqueta Fornecedor
  if (d.cadastroClienteId) {
    const u = guard.session.user;
    const podeFornecedor = podePerfilFornecedor((m, a) => pode(u.permissoes, m, a as never, u.role));
    const r = await prisma.$transaction((tx) => marcarFornecedorAoLancar(tx, { empresaId, ...quem }, d.cadastroClienteId!, podeFornecedor));
    if (!r.ok) return erroNoCampo("fornecedorId", r.motivo);
    fornecedor = { fornecedorId: r.fornecedorId, nome: r.nome, documento: r.documento };
  }
  // O nome do favorecido (texto da conta): o do fornecedor ou o do colaborador
  const favorecido = fornecedor.nome ?? colaborador.nome ?? "";
  const tecnicoId = colaborador.tecnicoId ?? null;
  if (regra) {
    // Repetir: a regra e TODAS as ocorrências de uma vez, na mesma transação (ou tudo, ou nada)
    const r = await prisma.$transaction((tx) => daManutencao(tx, () => criarRepeticaoPagar(tx, {
      empresaId, usuarioId: guard.session.user.id ?? null, regra, rateio: rateio?.linhas ?? null, mesesAceitos: d.mesesFechadosVistos,
      dados: {
        descricao: d.descricao, valor: d.valorTotal,
        fornecedorId: fornecedor.fornecedorId ?? null, fornecedorNome: favorecido, fornecedorCnpj: fornecedor.documento ?? null,
        tecnicoId, valorEstimado: !!d.valorEstimado,
        categoriaId: categoria.categoriaId ?? null, centroCustoId: centro.centroCustoId ?? null,
        contaBancariaId: contaPagamento.contaBancariaId ?? null, formaPagamento: d.formaPagamento || null,
        codigoReferencia: d.codigoReferencia || null, observacao: d.observacao || null, projetoId: obra.projetoId ?? null,
      },
    }), (x) => x.contas[0].id), { timeout: 60_000, maxWait: 10_000 });
    if (obra.projetoId) {
      for (const c of r.contas) await registrarContaNaObra(empresaId, quem, null, obra.projetoId, { numero: c.numero, descricao: d.descricao, valorTotal: d.valorTotal });
    }
    return NextResponse.json({
      recorrenciaId: r.recorrencia.id, ocorrencias: r.contas.length,
      contas: r.contas.map((c) => ({ id: c.id, numero: c.numero, recorrenciaNumero: c.recorrenciaNumero })),
    }, { status: 201 });
  }

  const numero = await proximoNumeroContaPagar(empresaId);
  // Os mesmos campos da importação de despesas por planilha (lib/financeiro/nova-despesa-server)
  const dados = { chaveNfe, ...(pix?.ok && { pagamentoDestino: destinoComPix(pix, { nome: favorecido, documento: fornecedor.documento }) as unknown as Prisma.InputJsonValue }), ...dadosDaNovaDespesa(empresaId, numero, {
    fornecedorId: fornecedor.fornecedorId, favorecido, fornecedorCnpj: fornecedor.documento ?? null, tecnicoId,
    descricao: d.descricao, valor: d.valorTotal, dataVencimento: d.dataVencimento, dataCompetencia: d.dataCompetencia,
    formaPagamento: d.formaPagamento, banco: d.banco, contaBancariaId: contaPagamento.contaBancariaId ?? null,
    pedidoCompraId: d.pedidoCompraId, observacao: d.observacao, categoriaId: categoria.categoriaId ?? null,
    centroCustoId: centro.centroCustoId ?? null, projetoId: obra.projetoId ?? null, codigoReferencia: d.codigoReferencia,
    criadoPorId: guard.session.user.id ?? null,
  }) };
  if (!parcelado) {
    // Com rateio: a conta e as linhas na MESMA transação. "Pago": o pagamento também (ou tudo, ou nada)
    const conta = await prisma.$transaction((tx) => daManutencao(tx, async () => {
      await exigirMesAberto(tx, empresaId, [dados.dataCompetencia ?? dados.dataVencimento], d.mesesFechadosVistos);
      const c = await tx.contaPagar.create({ data: { ...dados, ...boleto.dados } });
      if (rateios[0]) await gravarRateioPagar(tx, { empresaId, contaId: c.id, linhas: rateios[0] });
      if (!d.baixaEm) return c;
      const { conta: paga } = await registrarPagamentoPagar(tx, {
        empresaId, contaId: c.id,
        pagamento: {
          valor: d.valorTotal, dataPagamento: new Date(d.baixaEm.slice(0, 10)), formaPagamento: d.formaPagamento || null,
          contaBancariaId: contaPagamento.contaBancariaId ?? null, banco: contaPagamento.banco ?? d.banco ?? null, usuarioId: guard.session.user.id ?? null,
        },
      });
      return paga ?? c;
    }, (c) => c.id), { timeout: 20_000 });
    if (conta.projetoId) await registrarContaNaObra(empresaId, quem, null, conta.projetoId, conta);
    return NextResponse.json(conta, { status: 201 });
  }
  // Parcelado: cada parcela é uma conta a pagar inteira, todas na MESMA transação (ou todas, ou nenhuma), apontando
  // para a 1ª (lib/financeiro/nova-despesa.ts)
  const contas = await prisma.$transaction((tx) => daManutencao(tx, async () => {
    await exigirMesAberto(tx, empresaId, parcelasDaDespesa(numero, d.parcelas!).map((p) => dados.dataCompetencia ?? p.dataVencimento), d.mesesFechadosVistos);
    const criadas: Awaited<ReturnType<typeof tx.contaPagar.create>>[] = [];
    for (const [i, p] of parcelasDaDespesa(numero, d.parcelas!).entries()) {
      const lancamentoId: string | undefined = criadas[0]?.id;
      // Com rateio, cada parcela leva o dela (na proporção do valor) e a categoria e o centro da maior linha dela
      const linhas = rateios[i];
      const principal = linhas ? principalDoRateio(linhas) : null;
      const c = await tx.contaPagar.create({
        data: {
          ...dados, ...p, valorPago: 0, saldoRestante: p.valorTotal, ...(lancamentoId && { lancamentoId }),
          ...(principal && { categoriaId: principal.categoriaId, centroCustoId: principal.centroCustoId }),
        },
      });
      if (linhas) await gravarRateioPagar(tx, { empresaId, contaId: c.id, linhas });
      // A 1ª parcela é o lançamento: aponta para ela mesma
      criadas.push(lancamentoId ? c : await tx.contaPagar.update({ where: { id: c.id }, data: { lancamentoId: c.id } }));
    }
    return criadas;
  }, (cs) => cs[0].id), { timeout: 20_000 });
  for (const c of contas) if (c.projetoId) await registrarContaNaObra(empresaId, quem, null, c.projetoId, c);
  return NextResponse.json({ ...contas[0], parcelas: contas.map((c) => ({ id: c.id, numero: c.numero })) }, { status: 201 });
}
