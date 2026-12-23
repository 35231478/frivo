import { NextRequest, NextResponse } from "next/server";
import { prepararEscolha } from "@/lib/clientes/escolha-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { respostaRefEmpresa, validarRefEmpresa, validarRefsEmpresa } from "@/lib/ref-empresa";
import { pedidoCompraEdicaoSchema } from "@/lib/validations";
import { MSG_PEDIDO_MUDOU, mudancasPedido, pedidoEditavel, problemaDoRecebido, podeEditarPedido, podeVerPedido, type PedidoComparavel } from "@/lib/compras/pedido";
import { carregarPedido, compradorValido, pedidoNoEscopo, pedidoParaTela, registrarEventoPedido } from "@/lib/compras/pedido-server";
import { recalcularPedido } from "@/lib/compras/conciliacao-server";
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
  if (!podeEditarPedido(u, await pedidoNoEscopo(u, pedido))) return semPermissao();
  const semModulo = await exigirModuloNaApi(empresaId, "compras");
  if (semModulo) return semModulo;
  if (!pedidoEditavel(pedido.status)) {
    return NextResponse.json({ erro: "Pedido concluído ou cancelado não pode mais ser editado." }, { status: 409 });
  }

  const parsed = pedidoCompraEdicaoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return erroDeValidacao(parsed.error);
  }
  const d = parsed.data;
  const compradorId = d.compradorId || null;
  // Cadastro único, fase 2: quem é só Cliente vem com prefixo; confere sem gravar e marca a etiqueta Fornecedor
  // depois das conferências abaixo
  const escolha = await prepararEscolha(u, "fornecedor", d.fornecedorId, "fornecedorId");
  if (!escolha.ok) return escolha.resposta;
  let fornecedorId = escolha.marca ? null : d.fornecedorId || null;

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
    itens: pedido.itens.map((i) => ({ id: i.id, produtoId: i.produtoId, descricao: i.descricao, quantidade: Number(i.quantidade), unidade: i.unidade })),
  };
  const depois: PedidoComparavel = {
    prazoNecessario: prazo ? chaveDiaCivil(prazo) : null,
    compradorNome: comprador?.nome ?? null, fornecedorNome: fornecedor?.nome ?? null,
    observacao: d.observacao?.trim() || null, motivo,
    itens: itens.map((i) => ({ id: i.id, produtoId: i.produtoId || null, descricao: i.descricao, quantidade: i.quantidade, unidade: i.unidade })),
  };
  const mudancas = mudancasPedido(antes, depois);

  const recusa = await prisma.$transaction(async (tx) => {
    // FX-13: com o pedido trancado (a NF pode entrar no meio), confere a versão da tela e o que já foi recebido
    await tx.$queryRaw`SELECT id FROM pedidos_compra_interno WHERE id = ${id} FOR UPDATE`;
    const agora = await tx.pedidoCompraInterno.findUniqueOrThrow({
      where: { id },
      select: { status: true, atualizadoEm: true, itens: { select: { id: true, descricao: true, unidade: true, produtoId: true, vinculos: { select: { quantidade: true } } } } },
    });
    if (!pedidoEditavel(agora.status) || (d.versao && d.versao !== agora.atualizadoEm.toISOString())) return MSG_PEDIDO_MUDOU;
    const recebidos = agora.itens.filter((i) => i.vinculos.length);
    const problema = problemaDoRecebido(recebidos.map((i) => ({ ...i, recebido: i.vinculos.reduce((s, v) => s + Number(v.quantidade), 0) })), itens);
    if (problema) return problema;
    const manter = itens.filter((i) => i.id).map((i) => i.id!);
    await tx.pedidoCompraItem.deleteMany({ where: { pedidoId: id, id: { notIn: manter } } });
    for (const it of itens) {
      const campos = {
        produtoId: it.produtoId || null, descricao: it.descricao, quantidade: it.quantidade, unidade: it.unidade,
        valorEstimado: it.valorEstimado ?? null, observacao: it.observacao ?? null,
      };
      if (it.id) await tx.pedidoCompraItem.update({ where: { id: it.id }, data: campos });
      else await tx.pedidoCompraItem.create({ data: { pedidoId: id, ...campos } });
    }
    await tx.pedidoCompraInterno.update({
      where: { id },
      data: { compradorId, fornecedorId, prazoNecessario: prazo, observacao: depois.observacao, motivo },
    });
    if (mudancas.length) {
      await registrarEventoPedido({ empresaId, pedidoId: id, tipo: "EDITADO", detalhe: mudancas.join("\n"), usuarioId: u.id }, tx);
    }
    // A quantidade pedida mudou com parte recebida: a situação acompanha (o resto que não vem mais conclui o pedido)
    if (recebidos.length) await recalcularPedido(tx, id, [], new Map());
    return null;
  });
  if (recusa) return NextResponse.json({ erro: recusa }, { status: 409 });

  const atualizado = await carregarPedido(id, empresaId);
  return NextResponse.json({ ...pedidoParaTela(atualizado!, u), mudancas });
}
