import { NextRequest, NextResponse } from "next/server";
import { ErroMudouAgora, corpoMudou } from "@/lib/ao-mesmo-tempo/edicao";
import { quemEditouCompra } from "@/lib/ao-mesmo-tempo/quem-server";
import { prepararEscolha } from "@/lib/clientes/escolha-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ErroMedida, gravarMedida, itensParaGravar, medidaNoCreate, type ComMedida } from "@/lib/compras/item-medida-server";
import { estimadoGravado, medidaNoHistorico, type ItemGravado } from "@/lib/compras/item-medida";
import { respostaRefEmpresa, validarRefEmpresa, validarRefsEmpresa } from "@/lib/ref-empresa";
import { pedidoCompraEdicaoSchema } from "@/lib/validations";
import { colunasDaCompra, conferirClassificacao, criarRepeticao, daTelaDaCompra, historicoDaCompra, lancarCompra, mexeNoLancamento, recusaDaCompra, respostaDaCompra } from "@/lib/compras/compra-server";
import { ErroRecebimento, desfazerRecebimentos, modulosDaCompra } from "@/lib/compras/recebimento-server";
import { recebidoDoItem } from "@/lib/compras/recebimento-calc";
import { LABEL_TIPO_COMPRA, movimentoDoPedido, statusDoMovimento, type TipoCompra } from "@/lib/compras/movimento";
import { erroNoCampo } from "@/lib/forms/erros-server";
import { MSG_PEDIDO_MUDOU, mudancasPedido, pedidoEditavel, problemaDoRecebido, podeEditarPedido, podeVerPedido, podeVincularNf, veValoresDoPedido, type PedidoComparavel } from "@/lib/compras/pedido";
import { classificarContasDaNota, dadosDaCompraComNota } from "@/lib/compras/compra-com-nota-server";
import { carregarPedido, compradorValido, entrouPelaNota, impedimentoAlterar, pedidoNoEscopo, pedidoParaTela, registrarEventoPedido, soTrocaOTipo, travaDoMovimento } from "@/lib/compras/pedido-server";
import { recalcularPedido } from "@/lib/compras/conciliacao-server";
import { soltarNotasDaCompraLancada } from "@/lib/compras/nota-na-compra-lancada-server";
import { chaveDiaCivil, diaCivilDeChave } from "@/lib/fuso";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { exigirModuloNaApi } from "@/lib/permissoes-server";

type Params = { params: Promise<{ id: string }> };

const semPermissao = () => NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });

export async function GET(_: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const barrado = bloqueioPainelTecnico(session);
  if (barrado) return barrado;
  const { id } = await params;
  const u = session.user!;
  const pedido = await carregarPedido(id, u.empresaId);
  if (!pedido) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  const acesso = await pedidoNoEscopo(u, pedido);
  if (!podeVerPedido(u, acesso)) return semPermissao();
  return NextResponse.json(pedidoParaTela(pedido, u, acesso));
}

/**
 * Com `movimento` (a tela da compra): troca Cotação, Pedido, Compra e Cancelada a qualquer hora, até a compra receber
 * mercadoria ou gerar conta a pagar (`travaDoMovimento`). Compra = entra no estoque e no financeiro. A já recebida sem NF
 * de uma vez só também abre: o que mexe no estoque ou nas contas desfaz o recebimento e lança de novo, na mesma transação.
 * A que entrou pela nota grava só o que não veio dela (categoria, centro, código, data prevista, comprador, motivo e
 * observação): o resto do corpo é ignorado, e o estoque não muda.
 *
 * Edição inline do pedido (itens, prazo, comprador, fornecedor, observação, motivo do avulso) até concluir
 * ou cancelar. Cada mudança vai para o histórico. Itens com `id` deste pedido são atualizados (o custo
 * real fica), os sem `id` entram, os que sumiram saem.
 */
export async function PUT(req: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session) return NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
  const barrado = bloqueioPainelTecnico(session);
  if (barrado) return barrado;
  const { id } = await params;
  const u = session.user!;
  const empresaId = u.empresaId;

  const pedido = await carregarPedido(id, empresaId);
  if (!pedido) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  const acesso = await pedidoNoEscopo(u, pedido);
  if (!podeEditarPedido(u, acesso)) return semPermissao();
  const comValores = veValoresDoPedido(u, acesso);
  const semModulo = await exigirModuloNaApi(empresaId, "compras");
  if (semModulo) return semModulo;
  const lido = await req.json().catch(() => null);
  const telaDaCompra = !!(lido as { movimento?: unknown } | null)?.movimento;
  if (telaDaCompra && !comValores) return semPermissao();
  const impedimento = telaDaCompra ? impedimentoAlterar(pedido) : pedidoEditavel(pedido.status) ? null : "Pedido concluído ou cancelado não pode mais ser editado.";
  if (impedimento) return NextResponse.json({ erro: impedimento }, { status: 409 });

  const parsed = pedidoCompraEdicaoSchema.safeParse(lido);
  if (!parsed.success) {
    return erroDeValidacao(parsed.error);
  }
  let itensLidos: Awaited<ReturnType<typeof itensParaGravar<(typeof parsed.data.itens)[number]>>>;
  // Quem edita sem ver os valores não os recebeu: o estimado gravado fica, e o de item novo ou de outro produto nasce vazio
  const daTela = comValores ? parsed.data.itens
    : parsed.data.itens.map((it) => ({ ...it, valorEstimado: estimadoGravado(pedido.itens.find((i) => i.id === it.id) as ItemGravado | undefined, it) }));
  try { itensLidos = await itensParaGravar(prisma, empresaId, daTela); }
  catch (e) { if (e instanceof ErroMedida) return erroNoCampo(`itens.${e.item}.fatorConversao`, e.message); throw e; }
  const d = { ...parsed.data, itens: itensLidos };
  const compra = daTelaDaCompra(d) ? d : null;
  const recebida = !pedidoEditavel(pedido.status);
  // Cancelada ou concluída sem NF, sem nada no estoque nem nas contas: ao trocar o tipo, a compra volta a valer
  const soTipo = soTrocaOTipo(pedido);
  // Outra pessoa salvou depois que a tela abriu: diz quem e pergunta. Gravar por cima vale sobre o que esta gravação leu
  const aberta = d.gravarPorCima ? pedido.atualizadoEm.toISOString() : d.versao || null;
  const mudou = (atualizadoEm: Date) => !!aberta && aberta !== atualizadoEm.toISOString();
  const recusar = async (e: unknown) => {
    if (!(e instanceof ErroMudouAgora)) return respostaDaCompra(e);
    const { quem, oque } = await quemEditouCompra(id);
    return NextResponse.json(corpoMudou(quem, [], oque), { status: 409 });
  };
  const modulos = compra ? await modulosDaCompra(empresaId) : { financeiro: false, estoque: false };
  // A compra que entrou pela nota: só o que não veio dela. Itens, valores, pagamento e estoque ficam como estão
  if (compra && entrouPelaNota(pedido)) {
    if (!podeVincularNf(u)) return semPermissao();
    if (compra.movimento !== "COMPRA") return erroNoCampo("movimento", travaDoMovimento(pedido)!, 409);
    const daNota = await dadosDaCompraComNota(empresaId, id);
    const categoriaAntes = pedido.categoria ?? daNota.categoria, centroAntes = pedido.centroCusto ?? daNota.centroCusto;
    const categoriaId = compra.categoriaId || null, centroCustoId = compra.centroCustoId || null, compradorId = d.compradorId || null;
    if (!categoriaId && categoriaAntes && modulos.financeiro && daNota.contas.length) return erroNoCampo("categoriaId", "Escolha a categoria.");
    if (compradorId !== pedido.compradorId && !(await compradorValido(empresaId, compradorId))) return erroNoCampo("compradorId", "O comprador precisa ser um usuário ativo com acesso a Compras.");
    try { await conferirClassificacao({ ...compra, contaBancariaId: null }, empresaId, { categoriaId: categoriaAntes?.id ?? null, centroCustoId: centroAntes?.id ?? null, contaBancariaId: null }); }
    catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }
    const [comprador, categoria, centro] = await Promise.all([
      compradorId ? prisma.usuario.findFirst({ where: { id: compradorId, empresaId }, select: { nome: true } }) : null,
      categoriaId ? prisma.categoriaFinanceira.findFirst({ where: { id: categoriaId, empresaId }, select: { nome: true } }) : null,
      centroCustoId ? prisma.centroCusto.findFirst({ where: { id: centroCustoId, empresaId }, select: { nome: true } }) : null,
    ]);
    const avulso = !pedido.ordemServicoId && !pedido.orcamentoId && !pedido.projetoId;
    const motivo = avulso ? d.motivo?.trim() || pedido.motivo : pedido.motivo;
    const prazo = diaCivilDeChave(d.prazoNecessario), observacao = d.observacao?.trim() || null, codigoReferencia = compra.codigoReferencia?.trim() || null;
    const fornecedorNome = pedido.fornecedor?.nome ?? null;
    const mudancas = mudancasPedido({
      prazoNecessario: pedido.prazoNecessario ? chaveDiaCivil(pedido.prazoNecessario) : null, compradorNome: pedido.comprador?.nome ?? null, fornecedorNome, observacao: pedido.observacao, motivo: pedido.motivo, itens: [],
      campos: { "Código de referência": pedido.codigoReferencia, Categoria: categoriaAntes?.nome ?? null, "Centro de custo": centroAntes?.nome ?? null },
    }, {
      prazoNecessario: prazo ? chaveDiaCivil(prazo) : null, compradorNome: comprador?.nome ?? null, fornecedorNome, observacao, motivo, itens: [],
      campos: { "Código de referência": codigoReferencia, Categoria: categoria?.nome ?? null, "Centro de custo": centro?.nome ?? null },
    });
    try {
      await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM pedidos_compra_interno WHERE id = ${id} FOR UPDATE`;
        const agora = await tx.pedidoCompraInterno.findUniqueOrThrow({ where: { id }, select: { status: true, atualizadoEm: true } });
        if (agora.status !== pedido.status) throw new ErroRecebimento(409, MSG_PEDIDO_MUDOU);
        if (mudou(agora.atualizadoEm)) throw new ErroMudouAgora();
        await tx.pedidoCompraInterno.update({ where: { id }, data: { compradorId, prazoNecessario: prazo, observacao, motivo, codigoReferencia, categoriaId, centroCustoId } });
        await classificarContasDaNota(tx, {
          empresaId, usuarioId: u.id, pedidoId: id, numero: pedido.numero,
          ...(categoriaId !== (categoriaAntes?.id ?? null) && { categoriaId }), ...(centroCustoId !== (centroAntes?.id ?? null) && { centroCustoId }),
        });
        if (mudancas.length) await registrarEventoPedido({ empresaId, pedidoId: id, tipo: "EDITADO", detalhe: mudancas.join("\n"), usuarioId: u.id }, tx);
        if (!pedido.recorrenciaId) await criarRepeticao(tx, { empresaId, usuarioId: u.id, pedidoId: id, numero: pedido.numero, dados: compra, fornecedorId: pedido.fornecedorId });
      }, { timeout: 30_000 });
    } catch (e) { return recusar(e); }
    return NextResponse.json({ ...pedidoParaTela((await carregarPedido(id, empresaId))!, u), mudancas, avisos: [] });
  }
  const compradorId = d.compradorId || null;
  // Cadastro único, fase 2: quem é só Cliente vem com prefixo; confere sem gravar e marca a etiqueta Fornecedor
  // depois das conferências abaixo
  const escolha = await prepararEscolha(u, "fornecedor", d.fornecedorId, "fornecedorId");
  if (!escolha.ok) return escolha.resposta;
  let fornecedorId = escolha.marca ? null : d.fornecedorId || null;
  if (compra) {
    const parcial = pedido.status === "PARCIAL";
    if (parcial && compra.movimento === "COTACAO") return erroNoCampo("movimento", "Parte já chegou: o pedido não volta para Cotação.", 409);
    if (parcial && compra.movimento === "COMPRA") return erroNoCampo("movimento", "Parte já chegou: para o restante, use Receber.", 409);
    if (parcial && compra.movimento === "CANCELADA") return erroNoCampo("movimento", "Parte já chegou: para cancelar, devolva os itens antes.", 409);
    const de = movimentoDoPedido(pedido), trava = compra.movimento === de ? null : travaDoMovimento(pedido);
    if (trava) return erroNoCampo("movimento", trava, 409);
    if (soTipo && compra.movimento === de) return erroNoCampo("movimento", "Escolha outro tipo de movimento.", 409);
    const recusa = await recusaDaCompra(u, { ...compra, fornecedorId: escolha.marca ? "novo" : fornecedorId }, { modulos, recebida: recebida && !soTipo, atual: pedido });
    if (recusa) return recusa;
  }
  if (compra?.movimento === "CANCELADA") {
    const motivoCancelamento = compra.motivoCancelamento!.trim();
    try {
      await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM pedidos_compra_interno WHERE id = ${id} FOR UPDATE`;
        const agora = await tx.pedidoCompraInterno.findUniqueOrThrow({ where: { id }, select: { status: true, atualizadoEm: true } });
        if (agora.status !== pedido.status) throw new ErroRecebimento(409, MSG_PEDIDO_MUDOU);
        if (mudou(agora.atualizadoEm)) throw new ErroMudouAgora();
        if (recebida) {
          await soltarNotasDaCompraLancada(tx, { empresaId, usuarioId: u.id, pedidoId: id });
          await desfazerRecebimentos(tx, { empresaId, usuarioId: u.id, pedidoId: id, motivo: motivoCancelamento, refaz: false });
        }
        await tx.pedidoCompraInterno.update({ where: { id }, data: { status: "CANCELADO", statusEm: new Date() } });
        await registrarEventoPedido({ empresaId, pedidoId: id, tipo: "CANCELADO", detalhe: motivoCancelamento, usuarioId: u.id }, tx);
      }, { timeout: 30_000 });
    } catch (e) { return recusar(e); }
    return NextResponse.json({ ...pedidoParaTela((await carregarPedido(id, empresaId))!, u), mudancas: [] });
  }

  // Produto/fornecedor: da empresa; novo precisa estar ativo (o que já estava no pedido pode ficar)
  try {
    await validarRefsEmpresa("produto", d.itens.map((it) => it.produtoId), empresaId, "Produto", { novoAtivo: true, manter: pedido.itens.map((i) => i.produtoId) });
    await validarRefEmpresa("fornecedor", fornecedorId, empresaId, "Fornecedor", { novoAtivo: true, manter: [pedido.fornecedorId] });
  } catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }
  if (compradorId !== pedido.compradorId && !(await compradorValido(empresaId, compradorId))) {
    return NextResponse.json({ erro: "O comprador precisa ser um usuário ativo com acesso a Compras." }, { status: 400 });
  }

  if (escolha.marca) {
    const g = await escolha.gravar();
    if (!g.ok) return g.resposta;
    fornecedorId = g.id;
  }

  const idsAtuais = new Set(pedido.itens.map((i) => i.id));
  const itens = d.itens.map((it) => ({ ...it, id: it.id && idsAtuais.has(it.id) ? it.id : null }));
  const avulso = !pedido.ordemServicoId && !pedido.orcamentoId && !pedido.projetoId;
  const motivo = avulso ? d.motivo?.trim() || pedido.motivo : pedido.motivo;
  const prazo = diaCivilDeChave(d.prazoNecessario);

  const [comprador, fornecedor] = await Promise.all([
    compradorId ? prisma.usuario.findFirst({ where: { id: compradorId, empresaId }, select: { nome: true } }) : null,
    fornecedorId ? prisma.fornecedor.findFirst({ where: { id: fornecedorId, empresaId }, select: { nome: true } }) : null,
  ]);
  const antes: PedidoComparavel = {
    prazoNecessario: pedido.prazoNecessario ? chaveDiaCivil(pedido.prazoNecessario) : null,
    compradorNome: pedido.comprador?.nome ?? null, fornecedorNome: pedido.fornecedor?.nome ?? null,
    observacao: pedido.observacao, motivo: pedido.motivo,
    itens: pedido.itens.map((i) => ({ id: i.id, produtoId: i.produtoId, descricao: i.descricao, ...medidaNoHistorico({ quantidade: Number(i.quantidade), unidade: i.unidade, medida: (i as ComMedida).medida }) })),
  };
  const depois: PedidoComparavel = {
    prazoNecessario: prazo ? chaveDiaCivil(prazo) : null,
    compradorNome: comprador?.nome ?? null, fornecedorNome: fornecedor?.nome ?? null,
    observacao: d.observacao?.trim() || null, motivo,
    itens: itens.map((i) => ({ id: i.id, produtoId: i.produtoId || null, descricao: i.descricao, ...medidaNoHistorico(i) })),
  };
  const telaAntes = compra ? pedidoParaTela(pedido, u) : null;
  if (compra) {
    const h = await historicoDaCompra(empresaId, telaAntes!.compra!, compra);
    antes.campos = h.antes; depois.campos = h.depois;
  }
  // O editor da OS, do orçamento e da obra só troca entre produtos e serviços; o resto da compra fica como estava
  const tipoCompra = d.tipoCompra;
  if (!compra && tipoCompra) {
    antes.campos = { "Tipo de compra": LABEL_TIPO_COMPRA[pedido.tipoCompra as TipoCompra] };
    depois.campos = { "Tipo de compra": LABEL_TIPO_COMPRA[tipoCompra] };
  }
  const mudancas = mudancasPedido(antes, depois);
  // A compra já lançada só sai e entra de novo quando muda o que mexe no estoque ou nas contas
  const relancar = !!compra && recebida && (soTipo || mexeNoLancamento({ compra: telaAntes!.compra!, fornecedorId: pedido.fornecedorId, itens: telaAntes!.itens }, compra, fornecedorId));
  let avisos: string[] = [];

  const gravar = () => prisma.$transaction(async (tx) => {
    // FX-13: com o pedido trancado (a NF pode entrar no meio), confere a versão da tela e o que já foi recebido
    await tx.$queryRaw`SELECT id FROM pedidos_compra_interno WHERE id = ${id} FOR UPDATE`;
    const agora = await tx.pedidoCompraInterno.findUniqueOrThrow({
      where: { id },
      select: {
        status: true, atualizadoEm: true,
        itens: { select: { id: true, descricao: true, unidade: true, produtoId: true, vinculos: { select: { quantidade: true } }, recebimentos: { select: { quantidade: true, quantidadeDevolvida: true } } } },
      },
    });
    if (recebida ? agora.status !== pedido.status : !pedidoEditavel(agora.status)) return MSG_PEDIDO_MUDOU;
    if (mudou(agora.atualizadoEm)) throw new ErroMudouAgora();
    if (recebida && !relancar) {
      // Só o cabeçalho mudou (código, comprador, motivo, observação): o que entrou no estoque e nas contas fica como está
      await tx.pedidoCompraInterno.update({ where: { id }, data: { compradorId, prazoNecessario: prazo, observacao: depois.observacao, motivo, codigoReferencia: compra!.codigoReferencia?.trim() || null } });
      if (mudancas.length) await registrarEventoPedido({ empresaId, pedidoId: id, tipo: "EDITADO", detalhe: mudancas.join("\n"), usuarioId: u.id }, tx);
      if (!pedido.recorrenciaId) await criarRepeticao(tx, { empresaId, usuarioId: u.id, pedidoId: id, numero: pedido.numero, dados: compra!, fornecedorId });
      return null;
    }
    if (recebida) {
      // A nota que documenta esta compra fica com ela, menos quando a compra deixa de ser do mesmo fornecedor ou de estar lançada
      if (compra!.movimento !== "COMPRA" || fornecedorId !== pedido.fornecedorId) await soltarNotasDaCompraLancada(tx, { empresaId, usuarioId: u.id, pedidoId: id });
      await desfazerRecebimentos(tx, { empresaId, usuarioId: u.id, pedidoId: id, motivo: `Compra ${pedido.numero} alterada`, refaz: compra!.movimento === "COMPRA" });
    }
    // Recebido pela NF e também sem NF: o item que já chegou não sai do pedido nem fica com menos do que veio
    const recebidos = recebida ? [] : agora.itens.map((i) => ({ ...i, recebido: recebidoDoItem(i) })).filter((i) => i.recebido > 0);
    const problema = problemaDoRecebido(recebidos, itens);
    if (problema) return problema;
    const manter = itens.filter((i) => i.id).map((i) => i.id!);
    await tx.pedidoCompraItem.deleteMany({ where: { pedidoId: id, id: { notIn: manter } } });
    for (const it of itens) {
      const campos = {
        produtoId: it.produtoId || null, descricao: it.descricao, quantidade: it.quantidade, unidade: it.unidade,
        valorEstimado: it.valorEstimado ?? null, observacao: it.observacao ?? null,
      };
      if (it.id) { await tx.pedidoCompraItem.update({ where: { id: it.id }, data: campos }); await gravarMedida(tx, empresaId, it.id, it.medida); }
      else await tx.pedidoCompraItem.create({ data: { pedidoId: id, ...campos, ...medidaNoCreate(empresaId, it.medida) } });
    }
    await tx.pedidoCompraInterno.update({
      where: { id },
      data: {
        compradorId, fornecedorId, prazoNecessario: prazo, observacao: depois.observacao, motivo,
        ...(compra ? colunasDaCompra(compra) : tipoCompra && !recebidos.length && { tipoCompra }),
        ...(compra && !recebidos.length && { status: statusDoMovimento(compra.movimento, "SOLICITADO"), ...(recebida && { statusEm: new Date() }) }),
      },
    });
    if (mudancas.length) {
      await registrarEventoPedido({ empresaId, pedidoId: id, tipo: "EDITADO", detalhe: mudancas.join("\n"), usuarioId: u.id }, tx);
    }
    // A quantidade pedida mudou com parte recebida: a situação acompanha (o resto que não vem mais conclui o pedido)
    if (recebidos.length) await recalcularPedido(tx, id, [], new Map());
    if (compra) {
      if (!pedido.recorrenciaId) await criarRepeticao(tx, { empresaId, usuarioId: u.id, pedidoId: id, numero: pedido.numero, dados: compra, fornecedorId });
      if (compra.movimento === "COMPRA") avisos = (await lancarCompra(tx, { empresaId, usuarioId: u.id, pedidoId: id, dados: compra, modulos })).avisos;
    }
    return null;
  }, { timeout: 30_000 });
  let recusa: string | null;
  try { recusa = await gravar(); } catch (e) { return recusar(e); }
  if (recusa) return NextResponse.json({ erro: recusa }, { status: 409 });

  const atualizado = await carregarPedido(id, empresaId);
  return NextResponse.json({ ...pedidoParaTela(atualizado!, u), mudancas, avisos });
}
