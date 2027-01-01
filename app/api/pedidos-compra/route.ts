import { NextRequest, NextResponse } from "next/server";
import { prepararEscolha } from "@/lib/clientes/escolha-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { Prisma, StatusPedidoCompra } from "@prisma/client";
import { daLista } from "@/lib/listagem/valor-do-endereco";
import { auth } from "@/lib/auth";
import { pode, type Permissoes } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { ErroMedida, aplicarMedidas, itensParaGravar, medidaNoCreate, type ComMedida } from "@/lib/compras/item-medida-server";
import { comoComprou } from "@/lib/compras/item-medida";
import { respostaRefEmpresa, validarRefEmpresa, validarRefsEmpresa } from "@/lib/ref-empresa";
import { pedidoCompraSchema } from "@/lib/validations";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { formatarData, whatsappLink } from "@/lib/utils";
import { diaCivilDeChave } from "@/lib/fuso";
import { MOTIVO_AVULSO_PADRAO, podeVincularNf, veValoresDoPedido } from "@/lib/compras/pedido";
import { ErroConciliacao, vincularNota } from "@/lib/compras/conciliacao-server";
import { classificarContasDaNota } from "@/lib/compras/compra-com-nota-server";
import { compradorValido, proximoNumeroPedido, registrarEventoPedido } from "@/lib/compras/pedido-server";
import type { QuemVe } from "@/lib/escopo/proprios";
import { MSG_FORA_DO_ESCOPO, noEscopo } from "@/lib/escopo/proprios-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { exigirModuloNaApi } from "@/lib/permissoes-server";
import { erroNoCampo } from "@/lib/forms/erros-server";
import { colunasDaCompra, criarRepeticao, daTelaDaCompra, lancarCompra, recusaDaCompra, recusarCompraRepetida, respostaDaCompra } from "@/lib/compras/compra-server";
import { modulosDaCompra } from "@/lib/compras/recebimento-server";
import { LABEL_MOVIMENTO } from "@/lib/compras/movimento";

const MSG_NOTA_NAO_CASA = "Nenhum item desta nota corresponde aos produtos da compra.";
const MSG_NOTA_NAO_COBRE = "A nota não tem todos os itens desta compra. Tire o que não veio nela ou salve como Pedido de compra.";

const naoAutorizado = () => NextResponse.json({ erro: "Sessão encerrada. Entre de novo." }, { status: 401 });
const semPermissao = () => NextResponse.json({ erro: "Sem permissão para esta ação. Fale com o administrador." }, { status: 403 });

/** "Ver só os próprios": a OS e o orçamento citados são da pessoa (sem a marca, sempre) */
const origemNoEscopo = async (u: QuemVe & { empresaId?: string | null }, osId: string | null, orcamentoId: string | null) =>
  (!osId || await noEscopo(u, "ordem", osId)) && (!orcamentoId || await noEscopo(u, "orcamento", orcamentoId));

/**
 * Lista de pedidos. Na OS/orçamento: quem vê a OS/orçamento (ou Compras); a lista geral: Compras, ou o
 * financeiro (a conta a pagar escolhe o pedido). Empresa sempre a da sessão.
 */
export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session) return naoAutorizado();
  const barrado = bloqueioPainelTecnico(session);
  if (barrado) return barrado;
  const u = session.user!;
  const p = u.permissoes as Permissoes;
  const sp = new URL(req.url).searchParams;
  const ordemServicoId = sp.get("ordemServicoId");
  const orcamentoId = sp.get("orcamentoId");
  const projetoId = sp.get("projetoId");

  const ok = pode(p, "compras", "visualizar", u.role)
    || (ordemServicoId ? pode(p, "ordens", "visualizar", u.role)
      : orcamentoId ? pode(p, "orcamentos", "visualizar", u.role)
        : projetoId ? pode(p, "projetos", "visualizar", u.role)
          : pode(p, "financeiro", "visualizar", u.role));
  if (!ok) return semPermissao();
  // Quem entra pela OS/orçamento (sem Compras) precisa ter essa origem no próprio escopo
  if (!pode(p, "compras", "visualizar", u.role) && !(await origemNoEscopo(u, ordemServicoId, orcamentoId))) return NextResponse.json({ erro: MSG_FORA_DO_ESCOPO }, { status: 404 });

  const where: Prisma.PedidoCompraInternoWhereInput = { empresaId: u.empresaId };
  const status = daLista(sp.get("status"), StatusPedidoCompra);
  if (status) where.status = status as Prisma.PedidoCompraInternoWhereInput["status"];
  if (ordemServicoId) where.ordemServicoId = ordemServicoId;
  if (orcamentoId) where.orcamentoId = orcamentoId;
  if (projetoId) where.projetoId = projetoId;
  if (sp.get("compradorId")) where.compradorId = sp.get("compradorId");

  // FIN-36: a conta a pagar só precisa do número dos pedidos do fornecedor escolhido que não foram
  // cancelados (?resumo=1&fornecedorId=…), não da lista inteira com itens, OS e obra.
  if (sp.get("resumo") === "1") {
    const fornecedorId = sp.get("fornecedorId");
    if (!fornecedorId) return NextResponse.json([]);
    const resumo = await prisma.pedidoCompraInterno.findMany({
      where: { ...where, fornecedorId, ...(status ? {} : { status: { not: "CANCELADO" } }) },
      select: { id: true, numero: true },
      orderBy: { criadoEm: "desc" },
    });
    return NextResponse.json(resumo);
  }

  const pedidos = await prisma.pedidoCompraInterno.findMany({
    where,
    include: {
      itens: { orderBy: { id: "asc" } },
      comprador: { select: { id: true, nome: true } },
      solicitante: { select: { id: true, nome: true } },
      fornecedor: { select: { id: true, nome: true } },
      ordemServico: { select: { id: true, numero: true, cliente: { select: { nome: true, nomeFantasia: true } } } },
      orcamento: { select: { id: true, codigo: true } },
      projeto: { select: { id: true, numero: true, titulo: true } },
    },
    orderBy: { criadoEm: "desc" },
    // Dentro de uma OS, orçamento, obra ou situação: todos. Sem filtro, os 200 mais recentes (nenhuma tela pede a lista solta)
    ...(ordemServicoId || orcamentoId || projetoId || status ? {} : { take: 200 }),
  });
  await aplicarMedidas(prisma, pedidos.flatMap((x) => x.itens));
  // Quem só enxerga a OS, o orçamento ou a obra vê o andamento, sem preço (lib/compras/pedido › veValoresDoPedido)
  return NextResponse.json(pedidos.map((x) => (veValoresDoPedido(u, x) ? x : {
    ...x, itens: x.itens.map((i: (typeof x.itens)[number] & ComMedida) => ({ ...i, valorEstimado: null, valorReal: null, ...(i.medida && { medida: { ...i.medida, valor: null } }) })),
    frete: null, seguro: null, impostos: null, outrasDespesas: null, desconto: null, parcelas: null, contaBancariaId: null, formaPagamento: null,
  })));
}

/**
 * Novo pedido. Da OS: quem edita a OS; do orçamento: quem edita o orçamento; avulso (reposição de
 * estoque, sem OS/orçamento): Compras › Gerenciar. Compras › Gerenciar também pede em qualquer origem.
 * Número do ano pelo maior sequencial da empresa; o histórico começa com "Pedido criado".
 */
export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session) return naoAutorizado();
  const barrado = bloqueioPainelTecnico(session);
  if (barrado) return barrado;
  const u = session.user!;
  const p = u.permissoes as Permissoes;
  const lido = await req.json().catch(() => null);
  const parsed = pedidoCompraSchema.safeParse(lido);
  if (!parsed.success) {
    return erroDeValidacao(parsed.error);
  }
  let itens: Awaited<ReturnType<typeof itensParaGravar<(typeof parsed.data.itens)[number]>>>;
  // A tela manda na unidade da compra (2 rolos); o pedido grava na do produto (30 m), com a medida ao lado
  try { itens = await itensParaGravar(prisma, u.empresaId, parsed.data.itens); }
  catch (e) { if (e instanceof ErroMedida) return erroNoCampo(`itens.${e.item}.fatorConversao`, e.message); throw e; }
  const data = { ...parsed.data, itens };
  const ordemServicoId = data.ordemServicoId || null;
  const orcamentoId = data.orcamentoId || null;
  const projetoId = data.projetoId || null;
  const avulso = !ordemServicoId && !orcamentoId && !projetoId;

  const ok = pode(p, "compras", "gerenciar", u.role)
    || (!!ordemServicoId && pode(p, "ordens", "editar", u.role))
    || (!!orcamentoId && pode(p, "orcamentos", "editar", u.role))
    || (!!projetoId && pode(p, "projetos", "editar", u.role));
  if (!ok) return semPermissao();
  if (!pode(p, "compras", "gerenciar", u.role) && !(await origemNoEscopo(u, ordemServicoId, orcamentoId))) return NextResponse.json({ erro: MSG_FORA_DO_ESCOPO }, { status: 404 });
  const empresaId = u.empresaId;
  // Compras desligado: não nasce pedido novo — nem pela OS, nem pelo orçamento. (Os que já
  // existem continuam aparecendo: desligar não apaga.) Fica DEPOIS do `pode()`, como em
  // `exigirPermissao`: a permissão do usuário é a primeira porta, o módulo da empresa é a
  // segunda — quem não tem a permissão não precisa saber o que a empresa usa. Esta rota confere
  // `pode()` na mão, por aceitar várias portas, então o portão é chamado aqui.
  // As conferências são só leitura e saem juntas; as recusas seguem na ordem de sempre
  const comErro = <T,>(p: Promise<T>) => p.then((v) => ({ v }), (e: unknown) => ({ e }));
  const produtosDoCatalogo = comErro(validarRefsEmpresa("produto", data.itens.map((it) => it.produtoId), empresaId, "Produto", { novoAtivo: true }));
  const compradorLido = comErro(compradorValido(empresaId, data.compradorId));
  const modulosLidos = daTelaDaCompra(data) ? comErro(modulosDaCompra(empresaId)) : null;
  const semModulo = await exigirModuloNaApi(empresaId, "compras");
  if (semModulo) return semModulo;

  // A OS/orçamento de origem precisa ser da mesma empresa (senão a permissão acima não vale nada)
  if (ordemServicoId && !(await prisma.ordemServico.findFirst({ where: { id: ordemServicoId, empresaId }, select: { id: true } }))) {
    return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });
  }
  if (orcamentoId && !(await prisma.orcamento.findFirst({ where: { id: orcamentoId, empresaId }, select: { id: true } }))) {
    return NextResponse.json({ erro: "Orçamento não encontrado. Atualize a página." }, { status: 404 });
  }
  if (projetoId && !(await prisma.projeto.findFirst({ where: { id: projetoId, empresaId }, select: { id: true } }))) {
    return NextResponse.json({ erro: "Obra não encontrada. Atualize a página." }, { status: 404 });
  }

  // Cadastro único, fase 2: quem é só Cliente vem com prefixo; confere sem gravar (permissão no servidor) e marca a
  // etiqueta Fornecedor logo antes de criar o pedido
  const escolha = await prepararEscolha(u, "fornecedor", data.fornecedorId, "fornecedorId");
  if (!escolha.ok) return escolha.resposta;
  if (escolha.marca) data.fornecedorId = null;
  // Nova compra: a tela mandou o tipo de movimento (sem ele, é o pedido da OS, do orçamento e da obra, como sempre)
  const compra = daTelaDaCompra(data) ? data : null;
  const cancelada = compra?.movimento === "CANCELADA";
  // A nota já lançada deu a entrada no estoque e as contas: a compra só se liga a ela
  const notaCompraId = compra && (compra.movimento === "PEDIDO" || compra.movimento === "COMPRA") ? data.notaCompraId || null : null;
  if (notaCompraId) {
    if (!podeVincularNf(u)) return semPermissao();
    const nota = await prisma.notaCompra.findFirst({ where: { id: notaCompraId, empresaId }, select: { status: true, fornecedorId: true, vinculosPedido: { select: { id: true }, take: 1 } } });
    if (!nota || nota.status !== "LANCADA" || nota.fornecedorId !== data.fornecedorId) return erroNoCampo("notaCompraId", "Escolha uma nota lançada deste fornecedor.");
    if (nota.vinculosPedido.length) return erroNoCampo("notaCompraId", "Esta nota já está em outra compra.", 409);
  }
  const lidos = await modulosLidos;
  if (lidos && "e" in lidos) throw lidos.e;
  const modulos = lidos?.v ?? { financeiro: false, estoque: false };
  if (compra) {
    const recusa = await recusaDaCompra(u, { ...compra, fornecedorId: escolha.marca ? "novo" : compra.fornecedorId, ...(notaCompraId && { gerarFinanceiro: false }) }, { modulos, nova: true });
    if (recusa) return recusa;
  }
  // Produtos do catálogo e fornecedor: da empresa e ativos (pedido novo = escolha nova)
  try {
    const fornecedor = comErro(validarRefEmpresa("fornecedor", data.fornecedorId || null, empresaId, "Fornecedor", { novoAtivo: true }));
    for (const lido of [await produtosDoCatalogo, await fornecedor]) if ("e" in lido) throw lido.e;
  } catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }
  const comprador = await compradorLido;
  if ("e" in comprador) throw comprador.e;
  if (!comprador.v) {
    return NextResponse.json({ erro: "O comprador precisa ser um usuário ativo com acesso a Compras." }, { status: 400 });
  }

  if (escolha.marca) {
    const g = await escolha.gravar();
    if (!g.ok) return g.resposta;
    data.fornecedorId = g.id;
  }

  const criar = () => prisma.$transaction(async (tx) => {
    const numero = await proximoNumeroPedido(empresaId, tx);
    if (compra && !cancelada && lido?.confirmarRepetida !== true) await recusarCompraRepetida(tx, { empresaId, dados: compra, fornecedorId: data.fornecedorId || null, itens: data.itens });
    const pedido = await tx.pedidoCompraInterno.create({
      data: {
        empresaId, numero, ordemServicoId, orcamentoId, projetoId, solicitanteId: u.id,
        compradorId: data.compradorId || null,
        fornecedorId: data.fornecedorId || null,
        status: cancelada ? "CANCELADO" : compra?.movimento === "COTACAO" ? "COTANDO" : "SOLICITADO",
        ...(compra ? colunasDaCompra(compra) : data.tipoCompra && { tipoCompra: data.tipoCompra }),
        motivo: avulso ? data.motivo?.trim() || MOTIVO_AVULSO_PADRAO : null,
        prazoNecessario: diaCivilDeChave(data.prazoNecessario),
        observacao: data.observacao?.trim() || null,
        itens: {
          create: data.itens.map((it) => ({
            produtoId: it.produtoId || null, descricao: it.descricao, quantidade: it.quantidade, unidade: it.unidade,
            valorEstimado: it.valorEstimado ?? null, observacao: it.observacao ?? null, ...medidaNoCreate(empresaId, it.medida),
          })),
        },
      },
      include: {
        itens: true,
        comprador: { select: { id: true, nome: true, telefone: true } },
        ordemServico: { select: { numero: true, cliente: { select: { nome: true, nomeFantasia: true } } } },
        orcamento: { select: { codigo: true } },
        projeto: { select: { numero: true, titulo: true } },
      },
    });
    if (data.itens.some((i) => i.medida)) await aplicarMedidas(tx, pedido.itens);
    await registrarEventoPedido({
      empresaId, pedidoId: pedido.id, tipo: "CRIADO", usuarioId: u.id,
      detalhe: `${pedido.itens.length} ${pedido.itens.length === 1 ? "item" : "itens"}${avulso ? ` · ${pedido.motivo}` : ""}${compra ? ` · ${LABEL_MOVIMENTO[compra.movimento]}` : ""}`,
    }, tx);
    let avisos: string[] = [];
    if (compra && cancelada) {
      // Só o registro: nada entra no estoque nem nas contas, e não se repete
      await registrarEventoPedido({ empresaId, pedidoId: pedido.id, tipo: "CANCELADO", detalhe: compra.motivoCancelamento!.trim(), usuarioId: u.id }, tx);
    } else if (compra) {
      await criarRepeticao(tx, { empresaId, usuarioId: u.id, pedidoId: pedido.id, numero, dados: compra, fornecedorId: data.fornecedorId || null });
      // Compra: entra no estoque e no financeiro junto (ou grava tudo, ou nada)
      const ligada = notaCompraId ? await vincularNota(tx, { empresaId, usuarioId: u.id, notaId: notaCompraId, pedidoId: pedido.id }) : null;
      if (ligada && compra.movimento === "COMPRA" && ligada.status !== "CONCLUIDO") throw new ErroConciliacao(MSG_NOTA_NAO_COBRE, 409);
      // Editar na nota sem pedido: a categoria e o centro escolhidos vão para as contas que a nota gerou
      if (ligada && data.classificarContas) await classificarContasDaNota(tx, { empresaId, usuarioId: u.id, pedidoId: pedido.id, numero, ...(compra.categoriaId && { categoriaId: compra.categoriaId }), centroCustoId: compra.centroCustoId || null });
      // Quem ligou foi a própria pessoa: o sino dela não acende
      if (ligada) await tx.pedidoCompraInterno.update({ where: { id: pedido.id }, data: { nfVistaEm: new Date() } });
      if (compra.movimento === "COMPRA" && !ligada) avisos = (await lancarCompra(tx, { empresaId, usuarioId: u.id, pedidoId: pedido.id, dados: compra, modulos, itens: pedido.itens })).avisos;
    }
    return { ...pedido, avisos };
  }, { timeout: 30_000 });
  // Dois pedidos ao mesmo tempo podem pegar o mesmo número: tenta de novo com o próximo
  let pedido: Awaited<ReturnType<typeof criar>> | null = null;
  for (let tentativa = 0; !pedido; tentativa++) {
    try { pedido = await criar(); }
    catch (e) {
      if (e instanceof ErroConciliacao) return erroNoCampo("notaCompraId", e.message === MSG_NOTA_NAO_COBRE ? e.message : MSG_NOTA_NAO_CASA, e.status);
      if (tentativa < 2 && e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") continue;
      return respostaDaCompra(e);
    }
  }

  // Aviso ao comprador designado (WhatsApp com o link do pedido)
  const link = `${req.nextUrl.origin}/compras/pedidos/${pedido.id}`;
  const origemTxt = pedido.ordemServico
    ? `OS: ${pedido.ordemServico.numero} — ${nomeExibido(pedido.ordemServico.cliente)}`
    : pedido.orcamento ? `Orçamento: ${pedido.orcamento.codigo}`
      : pedido.projeto ? `Obra: ${pedido.projeto.numero} — ${pedido.projeto.titulo}` : `Avulso: ${pedido.motivo}`;
  const mensagem =
    `*Pedido de Compra ${pedido.numero}*\n${origemTxt}\n` +
    pedido.itens.map((i) => ({ descricao: i.descricao, ...comoComprou({ quantidade: Number(i.quantidade), unidade: i.unidade, medida: (i as ComMedida).medida }) })).map((i) => `- ${i.descricao} — ${i.quantidade.toLocaleString("pt-BR")} ${i.unidade}`).join("\n") + "\n" +
    (pedido.prazoNecessario ? `Prazo: ${formatarData(pedido.prazoNecessario)}\n` : "") +
    (pedido.observacao ? `Observação: ${pedido.observacao}\n` : "") +
    `Ver detalhes: ${link}`;
  const whatsappUrl = pedido.comprador?.telefone && !cancelada ? whatsappLink(pedido.comprador.telefone, mensagem) : null;

  return NextResponse.json({ ...pedido, whatsappUrl, mensagem }, { status: 201 });
}
