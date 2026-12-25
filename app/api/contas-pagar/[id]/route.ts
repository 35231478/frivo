import { Prisma } from "@prisma/client";
import { LABELS_FORMA_PAGAMENTO, formatarMoeda } from "@/lib/utils";
import { ErroMudouAgora, compararEdicao, corpoMudou, type CampoAtual } from "@/lib/ao-mesmo-tempo/edicao";
import { quemEditouPagar } from "@/lib/ao-mesmo-tempo/quem-server";
import { exigirSemConciliacao } from "@/lib/financeiro/conciliacao-guarda";
import { prepararEscolha } from "@/lib/clientes/escolha-server";
import { PREFIXO_CADASTRO_CLIENTE } from "@/lib/clientes/escolha";
import { ErroConta, corpoErroConta } from "@/lib/financeiro/parcelas-server";
import { contaConciliada } from "@/lib/financeiro/lancamento-conciliado-server";
import { motivoEdicaoConciliada, soCamposLivres } from "@/lib/financeiro/lancamento-conciliado";
import { z } from "zod";
import { NextRequest, NextResponse } from "next/server";
import { voltarParaAprovacao } from "@/lib/financeiro/aprovacao-pagamento-server";
import { prisma } from "@/lib/prisma";
import { podeVerDadosPagamento, semDestinoDePagamento } from "@/lib/reembolso/pagamento";
import { modulosDesligados } from "@/lib/modulos/servidor";
import { vencimentoOriginalAoTrocar } from "@/lib/financeiro/vencimento-original";
import { contaPagarUpdateSchema } from "@/lib/validations";
import { exigirPermissao } from "@/lib/permissoes-server";
import { recalcularContaPagar } from "@/lib/financeiro-server";
import { erroDeValidacao, erroNoCampo } from "@/lib/forms/erros-server";
import { ErroObraDaConta, obraParaGravar, registrarContaNaObra } from "@/lib/projetos/conta-obra-server";
import { categoriaParaGravar, centroCustoParaGravar, colaboradorParaGravar, contaBancariaParaGravar, fornecedorParaGravar, respostaRefEmpresa } from "@/lib/ref-empresa";
import { ehReembolsoDeCampo, motivoContraparteTravada } from "@/lib/financeiro/lancamento";
import { boletoParaGravar } from "@/lib/financeiro/boleto-conta";
import { chaveDoDestino, destinoComPix, lerChavePix } from "@/lib/financeiro/chave-pix";
import { deduzirTipo, mascararChave, type DestinoPagamento } from "@/lib/reembolso/pagamento";
import { editarOcorrenciaComEscopo, ErroRecorrencia } from "@/lib/financeiro/conta-pagar-recorrencia-server";
import { CANCELAVEL, MSG_CANCELAR_DESPESA_CAMPO, MSG_VALOR_DESPESA_CAMPO, ehPagaPorInteiro, motivoEdicaoContaPagar, motivoNaoCancelarContaPagar, temDespesaDeCampo } from "@/lib/cadastros/regras-arquivar";
import { lerMotivoCancelamento } from "@/lib/financeiro/motivo-cancelamento";
import { distribuirRateio, motivoRateioInvalido, principalDoRateio, rotuloCategorias, temRateio, type LinhaRateio } from "@/lib/financeiro/rateio";
import { ErroRateio, rateioSchema } from "@/lib/financeiro/rateio-receber-server";
import { conferirRateioDespesa, gravarRateioPagar, lerRateioPagar } from "@/lib/financeiro/rateio-pagar-server";
import { registrarEventoCP } from "@/lib/financeiro/conta-pagar-evento-server";
import { descreverAlteracoes, type AlteracaoConta } from "@/lib/financeiro/conta-receber-gestao";
import { exigirValeLivre, MSG_VALE_OUTRA_PESSOA } from "@/lib/folha/vales-server";
import { recusaFolha, recusaVirarFolha } from "@/lib/financeiro/sigilo-folha-server";
import { motivoValorAbaixoDoPago } from "@/lib/financeiro/pagamento-pagar";
import { comRecusaDaConta } from "@/lib/financeiro/resposta-conta";
import { comMesAberto } from "@/lib/financeiro/mes-fechado-server";

/**
 * O corpo da edição + o rateio (P3): uma lista troca as linhas; null tira o rateio (a categoria e o centro de custo
 * do corpo voltam a valer). Sem rateio no corpo, o rateio que a conta tem vai para o valor novo, na proporção.
 */
const schemaEdicao = contaPagarUpdateSchema.extend({
  rateio: rateioSchema.optional().nullable(),
  /** Regra antiga sem fim, no "esta e as próximas": o término, contando esta conta (P4, sempre com fim) */
  ocorrencias: z.number().int().optional(),
  /** Cadastro único, fase 2: trocar para quem é só Cliente (o campo manda `cadastro:<id>`); ganha a etiqueta Fornecedor */
  cadastroClienteId: z.string().trim().optional().nullable(),
});

type Params = { params: Promise<{ id: string }> };

/** O que a edição grava, como está agora (lib/ao-mesmo-tempo/edicao) */
const camposDaConta = (c: Prisma.ContaPagarGetPayload<{ include: { categoriaFinanceira: { select: { nome: true } }; centroCusto: { select: { nome: true } }; contaBancaria: { select: { nome: true } }; projeto: { select: { titulo: true } } } }>, rateio: LinhaRateio[]): Record<string, CampoAtual> => ({
  fornecedorId: { rotulo: "Fornecedor", valor: c.fornecedorId, texto: c.fornecedor },
  tecnicoId: { rotulo: "Colaborador", valor: c.tecnicoId, texto: c.fornecedor },
  descricao: { rotulo: "Descrição", valor: c.descricao },
  valorTotal: { rotulo: "Valor", valor: c.valorTotal, texto: formatarMoeda(Number(c.valorTotal)), tipo: "numero" },
  dataVencimento: { rotulo: "Vencimento", valor: c.dataVencimento, tipo: "dia" },
  formaPagamento: { rotulo: "Forma de pagamento", valor: c.formaPagamento, texto: c.formaPagamento ? LABELS_FORMA_PAGAMENTO[c.formaPagamento] : null },
  categoriaId: { rotulo: "Categoria", valor: c.categoriaId, texto: c.categoriaFinanceira?.nome ?? null },
  centroCustoId: { rotulo: "Centro de custo", valor: c.centroCustoId, texto: c.centroCusto?.nome ?? null },
  contaBancariaId: { rotulo: "Conta bancária", valor: c.contaBancariaId, texto: c.contaBancaria?.nome ?? null },
  projetoId: { rotulo: "Obra", valor: c.projetoId, texto: c.projeto?.titulo ?? null },
  observacao: { rotulo: "Observação", valor: c.observacao },
  dataCompetencia: { rotulo: "Competência", valor: c.dataCompetencia, tipo: "dia" },
  codigoReferencia: { rotulo: "Código de referência", valor: c.codigoReferencia },
  previsaoPagamento: { rotulo: "Previsão de pagamento", valor: c.previsaoPagamento, tipo: "dia" },
  boleto: { rotulo: "Boleto", valor: c.linhaDigitavel },
  chavePix: { rotulo: "Chave PIX", valor: chaveDoDestino(c.pagamentoDestino) },
  rateio: { rotulo: "Rateio", valor: temRateio(rateio) ? rateio : null, texto: temRateio(rateio) ? "alterado" : "sem rateio", tipo: "rateio" },
});

export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const folha = await recusaFolha(guard.session.user!, id);
  if (folha) return folha;

  const conta = await prisma.contaPagar.findFirst({
    where: { id, empresaId: guard.session.user.empresaId },
    include: { pagamentos: { orderBy: { dataPagamento: "desc" } }, pedidoCompra: { select: { numero: true } }, categoriaFinanceira: { select: { id: true, nome: true, cor: true, ativo: true } }, centroCusto: { select: { id: true, nome: true, ativo: true } }, fornecedorCadastro: { select: { id: true, nome: true, documento: true, ativo: true } } },
  });
  if (!conta) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  const { permissoes, role, empresaId } = guard.session.user;
  return NextResponse.json(semDestinoDePagamento(conta, podeVerDadosPagamento(permissoes, role, await modulosDesligados(empresaId))));
}

export async function PUT(req: NextRequest, { params }: Params) {
  return comRecusaDaConta(() => editar(req, { params }));
}

async function editar(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const folha = await recusaFolha(guard.session.user!, id);
  if (folha) return folha;
  const empresaId = guard.session.user.empresaId;

  const existente = await prisma.contaPagar.findFirst({
    where: { id, empresaId },
    include: {
      despesaCampo: { select: { id: true, pagamento: true } }, _count: { select: { despesasReembolso: true, fechamentoLinhas: true } },
      categoriaFinanceira: { select: { nome: true } }, centroCusto: { select: { nome: true } }, contaBancaria: { select: { nome: true } }, projeto: { select: { titulo: true } },
      recebimentoCompra: { select: { pedido: { select: { projetoId: true } } } },
    },
  });
  if (!existente) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  const corpoLido = await req.json();
  const parsed = schemaEdicao.safeParse(corpoLido);
  if (!parsed.success) return erroDeValidacao(parsed.error);
  const d = parsed.data;
  const viraFolha = await recusaVirarFolha(guard.session.user!, d);
  if (viraFolha) return viraFolha;

  // Duas pessoas na mesma conta: o que esta tela não mexeu fica como a outra pessoa deixou; o que as duas mudaram, pergunta
  const conferir = !!corpoLido?.antes && corpoLido.gravarPorCima !== true;
  const comparada = compararEdicao(corpoLido?.antes, d, camposDaConta(existente, await lerRateioPagar(prisma, id)));
  if (conferir && comparada.conflitos.length) return NextResponse.json(corpoMudou(await quemEditouPagar(id), comparada.conflitos), { status: 409 });
  for (const campo of comparada.intocados) delete (d as Record<string, unknown>)[campo];
  // O fornecedor e o colaborador são um campo só na tela: a troca que a outra pessoa fez fica inteira
  if (comparada.intocados.some((c) => c === "fornecedorId" || c === "tecnicoId")) { delete d.fornecedorId; delete d.tecnicoId; }

  // Conciliada com o extrato do banco: só a descrição (e os anexos, pela rota deles), como no Conta Azul
  // (lib/financeiro/lancamento-conciliado). A paga e conciliada ainda troca a descrição.
  const conciliada = await contaConciliada(empresaId, "pagar", id);
  const travadaConciliada = motivoEdicaoConciliada(conciliada, d);
  if (travadaConciliada) return NextResponse.json({ erro: travadaConciliada }, { status: 409 });
  // Cancelada está encerrada; a paga só muda a categoria, a competência e o centro de custo
  const travada = motivoEdicaoContaPagar(existente, d);
  if (travada && !(conciliada && existente.status !== "CANCELADO" && soCamposLivres(d))) return NextResponse.json({ erro: travada }, { status: 409 });

  if (d.valorTotal !== undefined && Number(d.valorTotal) !== Number(existente.valorTotal) && temDespesaDeCampo(existente))
    return erroNoCampo("valorTotal", MSG_VALOR_DESPESA_CAMPO, 409);
  const abaixo = d.valorTotal !== undefined && motivoValorAbaixoDoPago(Number(d.valorTotal), Number(existente.valorPago));
  if (abaixo) return erroNoCampo("valorTotal", abaixo, 409);

  // A contraparte do Editar comum (P9): com `tecnicoId` no corpo, o favorecido é o que veio — o fornecedor, o
  // colaborador ou nenhum. Sem ele, vale a regra de antes (só o fornecedor escolhido muda). A conta da nota, do
  // reembolso e da comissão não troca.
  const trocaContraparte = d.tecnicoId !== undefined;
  if (trocaContraparte) {
    if (d.fornecedorId && d.tecnicoId) return erroNoCampo("fornecedorId", "Escolha o fornecedor ou o colaborador, não os dois.");
    const mudou = !!d.cadastroClienteId || (d.fornecedorId || null) !== existente.fornecedorId || (d.tecnicoId || null) !== existente.tecnicoId;
    const travada = motivoContraparteTravada({
      notaCompraId: existente.notaCompraId, reembolsoTipo: existente.reembolsoTipo,
      deDespesaCampo: ehReembolsoDeCampo(existente), deComissao: existente._count.fechamentoLinhas > 0,
    });
    if (mudou && travada) return erroNoCampo("fornecedorId", travada, 409);
    if (mudou && (await prisma.folhaVale.count({ where: { empresaId, contaPagarId: id } }))) return erroNoCampo("fornecedorId", MSG_VALE_OUTRA_PESSOA, 409);
  }

  // Cadastro único, fase 2: quem é só Cliente ganha a etiqueta Fornecedor (com a linha no Histórico) e a conta grava o
  // fornecedor dele. Permissão conferida no servidor; outra empresa e cadastro inativo são recusados
  let marcarFornecedor: (() => Promise<{ ok: true; id: string | null } | { ok: false; resposta: Response }>) | null = null;
  if (d.cadastroClienteId) {
    if (d.tecnicoId) return erroNoCampo("fornecedorId", "Escolha o fornecedor ou o colaborador, não os dois.");
    const p = await prepararEscolha(guard.session.user!, "fornecedor", `${PREFIXO_CADASTRO_CLIENTE}${d.cadastroClienteId}`, "fornecedorId");
    if (!p.ok) return p.resposta;
    marcarFornecedor = p.gravar;
    // Conferido sem gravar: até marcar, a conta segue com o fornecedor atual nas conferências abaixo
    d.fornecedorId = undefined;
  }

  // Categoria nova precisa ser ativa e da empresa; manter a atual (mesmo inativa) é aceito
  // Fornecedor: novo precisa ser ativo e da empresa; manter o atual (mesmo inativo) é aceito.
  // Sem fornecedorId no corpo nada muda (conta antiga sem cadastro segue com o texto).
  // Boleto: ausente = não mexe; "" ou null = tira; senão confere os DVs
  const boleto = boletoParaGravar(d.boleto);
  if (!boleto.ok) return NextResponse.json({ erro: boleto.erro }, { status: 400 });
  // Chave Pix: ausente = não mexe; "" ou null = tira. A do reembolso vem do cadastro do colaborador e não muda aqui
  const pix = d.chavePix ? lerChavePix(d.chavePix) : null;
  if (pix && !pix.ok) return erroNoCampo("chavePix", pix.erro);
  const destinoAtual = (existente.pagamentoDestino ?? null) as DestinoPagamento | null;
  const chaveAtual = chaveDoDestino(destinoAtual), chaveNova = pix?.ok ? pix.chave : null;
  const mudaPix = d.chavePix !== undefined && !existente.reembolsoTipo && chaveNova !== chaveAtual;
  let categoria: Awaited<ReturnType<typeof categoriaParaGravar>>;
  let fornecedor: Awaited<ReturnType<typeof fornecedorParaGravar>>;
  let centro: Awaited<ReturnType<typeof centroCustoParaGravar>>;
  let contaPagamento: Awaited<ReturnType<typeof contaBancariaParaGravar>>;
  let colaborador: Awaited<ReturnType<typeof colaboradorParaGravar>> = {};
  try {
    if (trocaContraparte) colaborador = await colaboradorParaGravar(d.tecnicoId, empresaId, existente.tecnicoId);
    [categoria, fornecedor, centro, contaPagamento] = await Promise.all([
      categoriaParaGravar(d.categoriaId, empresaId, existente.categoriaId, "DESPESA"),
      fornecedorParaGravar(d.fornecedorId, empresaId, existente.fornecedorId),
      centroCustoParaGravar(d.centroCustoId, empresaId, existente.centroCustoId),
      // Conta de pagamento: ausente = não mexe; nova precisa ser ativa e da empresa; manter a atual é aceito
      contaBancariaParaGravar(d.contaBancariaId, empresaId, existente.contaBancariaId),
    ]);
  } catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }
  // Rateio (P3), conferido antes de gravar qualquer coisa
  const rateioAtual = await lerRateioPagar(prisma, id);
  const valorFinal = d.valorTotal !== undefined ? Number(d.valorTotal) : Number(existente.valorTotal);
  /** As linhas que a conta passa a ter; null = o rateio não muda */
  let linhasNovas: LinhaRateio[] | null = null;
  if (d.rateio) {
    try {
      const r = await conferirRateioDespesa(empresaId, valorFinal, d.rateio, {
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
    if (valorFinal !== Number(existente.valorTotal)) {
      const novas = distribuirRateio(rateioAtual, valorFinal);
      const motivo = motivoRateioInvalido(valorFinal, novas);
      if (motivo) return erroNoCampo("valorTotal", `O valor novo não pode ser dividido no rateio: ${motivo}`);
      const p = principalDoRateio(novas);
      linhasNovas = novas;
      categoria = { categoriaId: p.categoriaId };
      centro = { centroCustoId: p.centroCustoId };
    }
  }

  // Projetos O-3: a obra da conta (o custo real da obra)
  let obra: { projetoId?: string | null } = {};
  try { obra = await obraParaGravar(d.projetoId, empresaId, existente); }
  catch (e) { if (e instanceof ErroObraDaConta) return erroNoCampo("projetoId", e.message, e.status); throw e; }

  // Cadastro único, fase 2: tudo conferido; quem era só Cliente ganha a etiqueta Fornecedor e a conta grava o
  // fornecedor dele
  if (marcarFornecedor) {
    const g = await marcarFornecedor();
    if (!g.ok) return g.resposta;
    const f = g.id ? await prisma.fornecedor.findFirst({ where: { id: g.id, empresaId }, select: { nome: true, documento: true } }) : null;
    if (!g.id || !f) return erroNoCampo("fornecedorId", "Cadastro não encontrado. Atualize a página.");
    fornecedor = { fornecedorId: g.id, nome: f.nome, documento: f.documento };
  }

  // DESPESA RECORRENTE: com alcance "esta e as próximas", valor e vencimento mudam a REGRA daqui para a
  // frente e passam às futuras em aberto. Os demais campos (descrição, categoria, fornecedor, boleto, obra…)
  // valem só para esta conta, pelo caminho de sempre logo abaixo (auditoria 05/12, F1: antes eram descartados).
  // Sem escopo (ou "ESTA"), a conta é independente e só ela muda.
  let alcance: { alcancadas: number } | null = null;
  if (d.escopo === "ESTA_E_PROXIMAS" && existente.recorrenciaId) {
    try {
      alcance = await editarOcorrenciaComEscopo(empresaId, id, "ESTA_E_PROXIMAS", {
        ...(d.ocorrencias !== undefined && { ocorrencias: d.ocorrencias }),
        ...(d.valorTotal !== undefined && { valorTotal: d.valorTotal }),
        ...(d.dataVencimento !== undefined && { dataVencimento: d.dataVencimento ? new Date(d.dataVencimento) : null }),
      }, guard.session.user.id);
    } catch (e) {
      if (e instanceof ErroConta) return NextResponse.json(corpoErroConta(e), { status: e.status });
      if (e instanceof ErroRecorrencia) return NextResponse.json({ erro: e.message }, { status: e.status });
      throw e;
    }
  }
  const valorEVencimentoAqui = !alcance;

  // A conta e as linhas do rateio na MESMA transação
  const gravar = () => prisma.$transaction((tx) => comMesAberto(tx, empresaId, { pagar: { id } }, async () => {
    if (conferir && !alcance) {
      // Travada: se outra gravação entrou depois da leitura lá em cima, esta não passa por cima dela
      await tx.$executeRaw`SELECT id FROM contas_pagar WHERE id = ${id} FOR UPDATE`;
      const agora = await tx.contaPagar.findUniqueOrThrow({ where: { id }, select: { atualizadoEm: true } });
      if (agora.atualizadoEm.getTime() !== existente.atualizadoEm.getTime()) throw new ErroMudouAgora();
    }
    // Conferido de novo com a conta travada: um pagamento que entrou agora conta
    if (d.valorTotal !== undefined && valorEVencimentoAqui) {
      const [{ pago }] = await tx.$queryRaw<{ pago: unknown }[]>`SELECT valor_pago AS pago FROM contas_pagar WHERE id = ${id} FOR UPDATE`;
      const motivo = motivoValorAbaixoDoPago(Number(d.valorTotal), Number(pago));
      if (motivo) throw new ErroConta(409, motivo, { campos: { valorTotal: motivo } });
      await exigirValeLivre(tx, empresaId, id, { valor: Number(d.valorTotal) });
    }
    await tx.contaPagar.update({
      where: { id },
      data: {
        ...(trocaContraparte
          ? {
            fornecedorId: fornecedor.fornecedorId ?? null, fornecedor: fornecedor.nome ?? colaborador.nome ?? "",
            fornecedorCnpj: fornecedor.documento ?? null, tecnicoId: colaborador.tecnicoId ?? null,
          }
          : fornecedor.fornecedorId && { fornecedorId: fornecedor.fornecedorId, fornecedor: fornecedor.nome, fornecedorCnpj: fornecedor.documento ?? null }),
        descricao: d.descricao,
        ...(valorEVencimentoAqui && {
          valorTotal: d.valorTotal,
          saldoRestante: d.valorTotal !== undefined ? Math.max(0, d.valorTotal - Number(existente.valorPago)) : undefined,
          dataVencimento: d.dataVencimento === undefined ? undefined : d.dataVencimento ? new Date(d.dataVencimento) : null,
          ...vencimentoOriginalAoTrocar(existente, d.dataVencimento === undefined ? undefined : d.dataVencimento ? new Date(d.dataVencimento) : null),
        }),
        formaPagamento: d.formaPagamento === undefined ? undefined : d.formaPagamento || null,
        banco: d.banco === undefined ? undefined : d.banco || null,
        contaBancariaId: contaPagamento.contaBancariaId,
        observacao: d.observacao === undefined ? undefined : d.observacao || null,
        categoriaId: categoria.categoriaId,
        centroCustoId: centro.centroCustoId,
        projetoId: obra.projetoId,
        dataCompetencia: d.dataCompetencia === undefined ? undefined : d.dataCompetencia ? new Date(d.dataCompetencia.slice(0, 10)) : null,
        codigoReferencia: d.codigoReferencia === undefined ? undefined : d.codigoReferencia || null,
        previsaoPagamento: d.previsaoPagamento === undefined ? undefined : d.previsaoPagamento ? new Date(d.previsaoPagamento.slice(0, 10)) : null,
        ...boleto.dados,
        ...(mudaPix && { pagamentoDestino: pix?.ok ? destinoComPix(pix, { nome: fornecedor.nome ?? existente.fornecedor, documento: fornecedor.documento ?? existente.fornecedorCnpj }, destinoAtual) as unknown as Prisma.InputJsonValue : Prisma.DbNull }),
      },
    });
    if (linhasNovas) await gravarRateioPagar(tx, { empresaId, contaId: id, linhas: linhasNovas });
    // Trocar a chave de quem recebe é o caminho de uma fraude: fica no Histórico, mascarada
    if (mudaPix) await registrarEventoCP({
      empresaId, contaPagarId: id, tipo: "EDITADA", usuarioId: guard.session.user.id ?? null,
      detalhe: `Chave PIX: ${mascararChave(chaveAtual ? deduzirTipo(chaveAtual) : null, chaveAtual)} → ${mascararChave(pix?.ok ? pix.tipo : null, chaveNova)}`,
    }, tx);
    // Financeiro › Histórico: o que mudou, na linha do tempo da despesa (sem mudança, nada é gravado)
    await registrarEventoCP({
      empresaId, contaPagarId: id, tipo: "EDITADA", usuarioId: guard.session.user.id ?? null,
      detalhe: oQueMudou(existente, d, {
        categoriaId: categoria.categoriaId, centroCustoId: centro.centroCustoId, contaBancariaId: contaPagamento.contaBancariaId,
        categoria: await nomeDe(tx.categoriaFinanceira, categoria.categoriaId), centro: await nomeDe(tx.centroCusto, centro.centroCustoId),
        rateio: linhasNovas && d.rateio !== undefined ? mudancaDoRateio(rateioAtual, linhasNovas) : null,
      }),
    }, tx);
  }));
  try { await gravar(); } catch (e) {
    if (e instanceof ErroMudouAgora) return NextResponse.json(corpoMudou(await quemEditouPagar(id, existente.atualizadoEm)), { status: 409 });
    throw e;
  }
  // Mudou o valor, o fornecedor ou os dados de pagamento da já aprovada: volta para aprovação (com as próximas, se elas mudaram)
  await voltarParaAprovacao(empresaId, { ...(!alcance && { ids: [id] }), usuarioId: guard.session.user.id });
  if (obra.projetoId !== undefined) await registrarContaNaObra(empresaId, { usuarioId: guard.session.user.id!, usuarioNome: guard.session.user.name || "Usuário" }, existente.projetoId, obra.projetoId, { numero: existente.numero, descricao: d.descricao ?? existente.descricao, valorTotal: d.valorTotal ?? existente.valorTotal });
  // Na paga nada do dinheiro mudou: a situação e a data do pagamento ficam como estão
  const conta = ehPagaPorInteiro(existente) ? await prisma.contaPagar.findUnique({ where: { id }, include: { pagamentos: true } }) : await recalcularContaPagar(id);
  return NextResponse.json(alcance ? { ...conta, ...alcance } : conta);
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const folha = await recusaFolha(guard.session.user!, id);
  if (folha) return folha;
  const empresaId = guard.session.user.empresaId;

  const existente = await prisma.contaPagar.findFirst({
    where: { id, empresaId },
    include: { despesaCampo: { select: { id: true } }, _count: { select: { despesasReembolso: true } } },
  });
  if (!existente) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });

  // Cancelar (não excluir) para preservar histórico; paga, no todo ou em parte, não cancela (sumiria com a saída do caixa);
  // a despesa de campo (reembolso) também não. Pacote D: vale a regra mais protetora (#1319), com pagamento lançado o
  // aviso pede o estorno antes; o pagamento conciliado é barrado no estorno, pela guarda da conciliação
  const motivo = motivoNaoCancelarContaPagar(existente) ?? (temDespesaDeCampo(existente) ? MSG_CANCELAR_DESPESA_CAMPO : null);
  if (motivo) return NextResponse.json({ erro: motivo }, { status: 409 });
  // D12 (05/12): o motivo é pedido e fica na conta, com a mesma regra do cancelamento em lote
  const lido = lerMotivoCancelamento(await req.json().catch(() => null));
  if (lido.erro !== undefined) return NextResponse.json({ erro: lido.erro, campo: "motivo" }, { status: 400 });
  try {
    await prisma.$transaction((tx) => comMesAberto(tx, empresaId, { pagar: { id } }, async () => {
      // Pagamento conciliado com o extrato do banco: não cancela sem desfazer a conciliação (lib/financeiro/conciliacao-guarda)
      await exigirSemConciliacao(tx, { empresaId, alvo: { contasPagar: [id] }, acao: "cancelar" });
      await exigirValeLivre(tx, empresaId, id, { cancelar: true });
      // Outra aba pode ter informado um pagamento desde a leitura: o banco confere de novo na hora de gravar
      const { count } = await tx.contaPagar.updateMany({ where: { id, empresaId, ...CANCELAVEL }, data: { status: "CANCELADO", motivoCancelamento: lido.motivo } });
      if (!count) throw new ErroConta(409, motivoNaoCancelarContaPagar(await tx.contaPagar.findUniqueOrThrow({ where: { id } })) ?? "A conta mudou. Atualize a tela e tente de novo.");
      await tx.contaPagarEvento.create({ data: { empresaId, contaPagarId: id, tipo: "CANCELADA", detalhe: lido.motivo || null, usuarioId: guard.session.user.id ?? null } });
    }));
  } catch (e) {
    if (e instanceof ErroConta) return NextResponse.json(corpoErroConta(e), { status: e.status });
    throw e;
  }
  return NextResponse.json({ ok: true });
}

const diaIso = (v: Date | string | null | undefined) => (v ? new Date(v).toISOString().slice(0, 10) : null);

/** "Rateio: sem rateio → 2 informadas"; as mesmas quantas linhas com outro conteúdo = "Rateio alterado" */
function mudancaDoRateio(antes: readonly LinhaRateio[], depois: readonly LinhaRateio[]): string | null {
  const [a, b] = [antes, depois].map((ls) => (temRateio(ls) ? rotuloCategorias(ls.length) : "sem rateio"));
  const linhas = (ls: readonly LinhaRateio[]) => JSON.stringify(ls.map((l) => [l.categoriaId, Number(l.valor), l.centros.map((c) => [c.centroCustoId, Number(c.valor)])]));
  return a !== b ? `Rateio: ${a} → ${b}` : linhas(antes) !== linhas(depois) ? "Rateio alterado" : null;
}

/** O nome da categoria ou do centro de custo escolhido, para o histórico */
async function nomeDe(onde: { findUnique: (a: { where: { id: string }; select: { nome: true } }) => Promise<{ nome: string } | null> }, id: string | null | undefined): Promise<string | null> {
  return id ? (await onde.findUnique({ where: { id }, select: { nome: true } }))?.nome ?? null : null;
}

/** O texto do evento "Editou a despesa", como no receber: "Campo: antes → depois" */
function oQueMudou(
  a: { descricao: string; valorTotal: unknown; dataVencimento: Date | null; formaPagamento: string | null; observacao: string | null; dataCompetencia: Date | null; codigoReferencia: string | null; categoriaId: string | null; centroCustoId: string | null; contaBancariaId: string | null; categoriaFinanceira: { nome: string } | null; centroCusto: { nome: string } | null },
  d: z.infer<typeof schemaEdicao>,
  o: { categoriaId?: string | null; centroCustoId?: string | null; contaBancariaId?: string | null; categoria?: string | null; centro?: string | null; rateio?: string | null },
): string {
  const antes: AlteracaoConta = {
    descricao: a.descricao, valor: Number(a.valorTotal), dataVencimento: diaIso(a.dataVencimento), formaPagamento: a.formaPagamento,
    observacao: a.observacao, dataCompetencia: diaIso(a.dataCompetencia), codigoReferencia: a.codigoReferencia,
  };
  const depois: AlteracaoConta = {
    ...(d.descricao !== undefined && { descricao: d.descricao }),
    ...(d.valorTotal !== undefined && { valor: d.valorTotal }),
    ...(d.dataVencimento !== undefined && { dataVencimento: d.dataVencimento ? d.dataVencimento.slice(0, 10) : null }),
    ...(d.formaPagamento !== undefined && { formaPagamento: d.formaPagamento || null }),
    ...(d.observacao !== undefined && { observacao: d.observacao || null }),
    ...(d.dataCompetencia !== undefined && { dataCompetencia: d.dataCompetencia ? d.dataCompetencia.slice(0, 10) : null }),
    ...(d.codigoReferencia !== undefined && { codigoReferencia: d.codigoReferencia || null }),
  };
  const partes = [descreverAlteracoes(antes, depois)].filter(Boolean);
  if (o.categoriaId !== undefined && (o.categoriaId ?? null) !== a.categoriaId) partes.push(`Categoria: ${a.categoriaFinanceira?.nome ?? "—"} → ${o.categoria ?? "—"}`);
  if (o.centroCustoId !== undefined && (o.centroCustoId ?? null) !== a.centroCustoId) partes.push(`Centro de custo: ${a.centroCusto?.nome ?? "—"} → ${o.centro ?? "—"}`);
  if (o.contaBancariaId !== undefined && (o.contaBancariaId ?? null) !== a.contaBancariaId) partes.push("Conta de pagamento alterada");
  if (o.rateio) partes.push(o.rateio);
  return partes.join("; ");
}
