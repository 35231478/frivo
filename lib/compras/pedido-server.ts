/**
 * Pedido de Compra (PCI) — o lado do servidor das regras de lib/compras/pedido.ts: número do ano pelo
 * MAIOR sequencial, histórico (eventos), última compra de cada produto e quem pode ser comprador.
 * Empresa SEMPRE a da sessão (quem chama passa).
 */
import { custosDe, itemComRecebido, recebidoDoItem, recebimentosParaCustos } from "@/lib/compras/recebimento-calc";
import { PEDIDO_ABERTO_PARA_NF } from "@/lib/compras/conciliacao";
import { custosLevados, custosQueFaltam, valorDasNotas, lerParcelas, movimentoDoPedido, parcelasQueFaltam, resumoDaCompra, totaisDaCompra, type TipoCompra } from "@/lib/compras/movimento";
import { Prisma } from "@prisma/client";
import { aplicarMedidas, mesmoPreco, type ComMedida } from "@/lib/compras/item-medida-server";
import { prisma } from "@/lib/prisma";
import { lerPorPartes } from "@/lib/ler-por-partes";
import { chaveDiaBR, chaveDiaCivil, horaBR } from "@/lib/fuso";
import { permissoesDoUsuario } from "@/lib/permissoes";
import type { QuemVe } from "@/lib/escopo/proprios";
import { noEscopo } from "@/lib/escopo/proprios-server";
import { proximoNumero } from "@/lib/numeracao-server";
import { ORIGENS_ENTRADA_COM_PRECO } from "@/lib/estoque/regras";
import { recebimentosDesfeitos } from "@/lib/compras/desfeitos-server";
import { custosInformadosDe } from "@/lib/estoque/custo-referencia";
import { precosPagos } from "@/lib/compras/preco-pago-server";
import {
  RECEBIMENTO_DESFEITO, impedimentoConcluirSemNf, impedimentoReabrir, origemDoPedido, pedidoEditavel, pedidoSemValores, podeEditarPedido, podeEnviarPedido, podeVincularNf, temAcessoCompras, veValoresDoPedido,
  type CompraDoPedidoTela, type NotaDoPedidoTela, type PedidoAcesso, type PedidoTela, type StatusPedido, type UltimaCompra, type UsuarioPedido,
} from "@/lib/compras/pedido";

type Tx = Prisma.TransactionClient | typeof prisma;

/**
 * Próximo número do PC ("PCI-147") pelo contador da empresa (Configurações › Numeração de
 * documentos), sob trava: dentro da transação recebida ou numa curta só para isso. Numeração contínua.
 */
export function proximoNumeroPedido(empresaId: string, db: Tx = prisma): Promise<string> {
  return db === prisma ? prisma.$transaction((tx) => proximoNumero(tx, empresaId, "pedido_compra")) : proximoNumero(db as Prisma.TransactionClient, empresaId, "pedido_compra");
}

/** Uma linha no histórico do pedido */
export function registrarEventoPedido(
  p: { empresaId: string; pedidoId: string; tipo: string; detalhe?: string | null; usuarioId?: string | null },
  db: Tx = prisma,
) {
  return db.pedidoCompraEvento.create({
    data: { empresaId: p.empresaId, pedidoId: p.pedidoId, tipo: p.tipo, detalhe: p.detalhe ?? null, usuarioId: p.usuarioId ?? null },
  });
}

/**
 * Última compra de cada produto (a dica do valor estimado): o PREÇO pago NA UNIDADE DO PRODUTO (sem o frete e os
 * impostos que entram no custo do estoque: preco-pago-server), o fornecedor e a data. Fontes, a mais recente vence:
 *  - entrada de estoque com custo, pela NF (traz o fornecedor e a data de emissão) ou manual (ES-03: ORIGENS_ENTRADA_COM_PRECO);
 *  - item de NF já vinculado ao produto (valor ÷ fator de conversão), mesmo antes de lançar.
 * A compra recebida sem NF traz o fornecedor do pedido; a desfeita (alterada ou cancelada) não conta.
 * Sem histórico, o produto não aparece no mapa.
 */
export async function ultimasCompras(empresaId: string, produtoIds: string[], db: Prisma.TransactionClient | typeof prisma = prisma): Promise<Record<string, UltimaCompra>> {
  const ids = [...new Set(produtoIds.filter(Boolean))];
  if (!ids.length) return {};
  const desfeitos = await recebimentosDesfeitos(empresaId, ids, db);
  const [movs, itensNf] = await Promise.all([
    db.movimentacaoEstoque.findMany({
      where: {
        empresaId, produtoId: { in: ids }, tipo: "ENTRADA", origem: { in: [...ORIGENS_ENTRADA_COM_PRECO] }, custoUnitario: { gt: 0 },
        ...(desfeitos.length && { OR: [{ refId: null }, { refId: { notIn: desfeitos } }] }),
      },
      orderBy: [{ produtoId: "asc" }, { data: "desc" }, { criadoEm: "desc" }],
      distinct: ["produtoId"],
      select: { produtoId: true, custoUnitario: true, data: true, refId: true },
    }),
    db.notaCompraItem.findMany({
      where: { produtoId: { in: ids }, valorUnitario: { gt: 0 }, nota: { empresaId } },
      orderBy: [{ produtoId: "asc" }, { nota: { dataEmissao: "desc" } }, { criadoEm: "desc" }],
      distinct: ["produtoId"],
      select: { produtoId: true, valorUnitario: true, fatorConversao: true, nota: { select: { dataEmissao: true, emitenteNome: true, fornecedor: { select: { nome: true } } } } },
    }),
  ]);
  const refs = movs.map((m) => m.refId).filter((x): x is string => !!x);
  const [precoDe, notas, semNota] = await Promise.all([
    precosPagos(empresaId, movs, db),
    db.notaCompra.findMany({
      where: { empresaId, id: { in: refs } },
      select: { id: true, dataEmissao: true, emitenteNome: true, fornecedor: { select: { nome: true } } },
    }),
    db.pedidoCompraRecebimento.findMany({ where: { empresaId, id: { in: refs } }, select: { id: true, pedido: { select: { fornecedor: { select: { nome: true } } } } } }),
  ]);
  const fornecedorSemNota = new Map(semNota.map((r) => [r.id, r.pedido.fornecedor?.nome ?? null]));
  const notaPorId = new Map(notas.map((n) => [n.id, n]));

  const r: Record<string, UltimaCompra> = {};
  const ficar = (produtoId: string, u: UltimaCompra) => {
    const atual = r[produtoId];
    if (!atual || new Date(u.data!).getTime() > new Date(atual.data!).getTime()) r[produtoId] = u;
  };
  for (const m of movs) {
    const nota = m.refId ? notaPorId.get(m.refId) : undefined;
    ficar(m.produtoId, {
      valorUnitario: precoDe(m),
      fornecedor: nota ? nota.fornecedor?.nome ?? nota.emitenteNome : (m.refId && fornecedorSemNota.get(m.refId)) || null,
      data: nota?.dataEmissao ?? m.data,
    });
  }
  for (const i of itensNf) {
    const fator = Number(i.fatorConversao) > 0 ? Number(i.fatorConversao) : 1;
    ficar(i.produtoId!, { valorUnitario: Number(i.valorUnitario) / fator, fornecedor: i.nota.fornecedor?.nome ?? i.nota.emitenteNome, data: i.nota.dataEmissao });
  }
  return r;
}

/** O preço sugerido de cada produto no pedido: o da última compra; sem compra, o custo informado no cadastro (a tela diz) */
export async function precosParaPedido(empresaId: string, produtoIds: string[], db: Prisma.TransactionClient | typeof prisma = prisma): Promise<Record<string, UltimaCompra>> {
  const r = await ultimasCompras(empresaId, produtoIds, db);
  const informados = await custosInformadosDe(empresaId, [...new Set(produtoIds.filter((id) => id && !r[id]))], db);
  for (const [id, valorUnitario] of informados) r[id] = { valorUnitario, fornecedor: null, data: null, doCadastro: true };
  return r;
}

/**
 * O pedido dos faltantes já nasce com o valor estimado (precosParaPedido), só quando quem pede pode ver o custo de compra.
 * `origem`: a frase do histórico dizendo quais saíram do custo do cadastro.
 */
export async function estimadosDosFaltantes(db: Prisma.TransactionClient, empresaId: string, itens: readonly { produtoId: string; descricao: string }[], comCusto: boolean) {
  const precos = comCusto ? await precosParaPedido(empresaId, itens.map((i) => i.produtoId), db) : {};
  const doCadastro = itens.filter((i) => precos[i.produtoId]?.doCadastro).map((i) => i.descricao);
  return {
    valor: (produtoId: string) => (precos[produtoId]?.valorUnitario > 0 ? Math.round(precos[produtoId].valorUnitario * 100) / 100 : null),
    origem: doCadastro.length ? ` · estimado pelo custo informado no cadastro: ${doCadastro.join("; ")}` : "",
  };
}

/** Quem pode ser comprador responsável: usuários ATIVOS da empresa com acesso a Compras */
export async function compradoresDaEmpresa(empresaId: string): Promise<{ id: string; nome: string }[]> {
  const usuarios = await prisma.usuario.findMany({
    where: { empresaId, ativo: true },
    select: { id: true, nome: true, role: true, perfilAcesso: { select: { ativo: true, permissoes: true } } },
    orderBy: { nome: "asc" },
  });
  return usuarios.filter((u) => temAcessoCompras({ role: u.role, permissoes: permissoesDoUsuario(u) })).map((u) => ({ id: u.id, nome: u.nome }));
}

/** O comprador escolhido é um dos que podem (vazio = sem comprador) */
export async function compradorValido(empresaId: string, compradorId: string | null | undefined): Promise<boolean> {
  if (!compradorId) return true;
  return (await compradoresDaEmpresa(empresaId)).some((c) => c.id === compradorId);
}

/** O que a tela e o PDF precisam do pedido (empresa da sessão) */
export const INCLUDE_PEDIDO = {
  itens: { orderBy: { id: "asc" }, include: { produto: { select: { id: true, nome: true } }, recebimentos: { select: { quantidade: true, quantidadeDevolvida: true, valorUnitario: true } } } },
  // Lacunas de Compras e Estoque: os recebimentos sem NF, com os itens e as contas a pagar
  recebimentos: {
    orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    include: {
      itens: { orderBy: { id: "asc" }, include: { pedidoItem: { select: { descricao: true, unidade: true } } } },
      contasPagar: { orderBy: [{ dataVencimento: "asc" }, { numero: "asc" }], select: { id: true, numero: true, valorTotal: true, saldoRestante: true, status: true, dataVencimento: true } },
      usuario: { select: { nome: true } },
    },
  },
  categoria: { select: { id: true, nome: true } },
  centroCusto: { select: { id: true, nome: true } },
  contaBancaria: { select: { id: true, nome: true } },
  recorrencia: { select: { id: true, nome: true } },
  anexos: { orderBy: [{ criadoEm: "asc" }, { id: "asc" }], select: { id: true, nome: true, tipo: true, tamanho: true, criadoEm: true } },
  comprador: { select: { id: true, nome: true, telefone: true } },
  solicitante: { select: { id: true, nome: true } },
  fornecedor: { select: { id: true, nome: true, email: true, telefone: true, ativo: true } },
  ordemServico: { select: { id: true, numero: true, cliente: { select: { nome: true, nomeFantasia: true } } } },
  orcamento: { select: { id: true, codigo: true, ordensServico: { select: { ordemServico: { select: { id: true, numero: true } } }, take: 1 } } },
  projeto: { select: { id: true, numero: true } },
  eventos: { orderBy: [{ criadoEm: "desc" }, { id: "desc" }], include: { usuario: { select: { nome: true } } } },
  vinculos: {
    orderBy: [{ criadoEm: "asc" }, { id: "asc" }],
    select: {
      pedidoItemId: true, quantidade: true, valorUnitario: true, automatico: true,
      nota: { select: { id: true, numero: true, serie: true, emitenteNome: true, dataEmissao: true, valorTotal: true, vinculosPedido: { select: { quantidade: true, valorUnitario: true } } } },
      pedidoItem: { select: { descricao: true, unidade: true } },
    },
  },
  // Trava do tipo de movimento: a conta lançada para esta compra
  contasPagar: { where: { status: { not: "CANCELADO" } }, orderBy: { numero: "asc" }, select: { numero: true } },
  // Decisão D20: NF ligada ao pedido pelo cabeçalho (além dos vínculos por item) também impede "Concluir sem NF"
  // (a que só documenta a compra já lançada não conta: a mercadoria e as contas são do recebimento sem NF)
  _count: { select: { notasCompra: { where: { lancadaPelaCompra: false } } } },
  notasCompra: { where: { lancadaPelaCompra: true }, orderBy: { dataEmissao: "asc" }, select: { id: true, numero: true, serie: true, emitenteNome: true, dataEmissao: true, lancadaPelaCompra: true } },
} satisfies Prisma.PedidoCompraInternoInclude;

export type PedidoCompleto = Prisma.PedidoCompraInternoGetPayload<{ include: typeof INCLUDE_PEDIDO }>;

/** Os itens com a quantidade e o valor exatos e a medida da compra; o preço dos recebimentos volta inteiro também */
export async function comMedidas<P extends { itens: PedidoCompleto["itens"]; recebimentos: PedidoCompleto["recebimentos"] }>(pedidos: readonly P[]): Promise<void> {
  const itens = await aplicarMedidas(prisma, pedidos.flatMap((p) => p.itens));
  const valorDe = new Map(itens.map((i) => [i.id, i.valorEstimado == null ? null : Number(i.valorEstimado)]));
  for (const r of pedidos.flatMap((p) => p.recebimentos)) for (const i of r.itens) {
    const v = valorDe.get(i.pedidoItemId);
    if (v != null && mesmoPreco(i.valorUnitario, v)) i.valorUnitario = new Prisma.Decimal(v);
  }
}

export async function carregarPedido(id: string, empresaId: string) {
  const p = await lerPorPartes({ where: { id, empresaId }, include: INCLUDE_PEDIDO } satisfies Prisma.PedidoCompraInternoFindFirstArgs, (a) => prisma.pedidoCompraInterno.findFirst(a), 4);
  if (p) await comMedidas([p]);
  return p;
}

/**
 * O acesso pela origem ("quem vê a OS/orçamento vê o pedido dela") só vale quando a origem está no escopo da pessoa:
 * com "Ver só os próprios", a OS ou o orçamento de outro vendedor não abre o pedido. Devolve o que as regras de
 * lib/compras/pedido (podeVerPedido, podeEditarPedido) conferem; Compras, comprador e solicitante seguem iguais.
 */
export async function pedidoNoEscopo<P extends { ordemServicoId?: string | null; orcamentoId?: string | null; compradorId?: string | null; solicitanteId?: string | null; projetoId?: string | null }>(
  u: QuemVe & { empresaId?: string | null }, pedido: P,
) {
  const [os, orcamento] = await Promise.all([
    pedido.ordemServicoId ? noEscopo(u, "ordem", pedido.ordemServicoId) : false,
    pedido.orcamentoId ? noEscopo(u, "orcamento", pedido.orcamentoId) : false,
  ]);
  return {
    compradorId: pedido.compradorId ?? null, solicitanteId: pedido.solicitanteId ?? null, projetoId: pedido.projetoId ?? null,
    ordemServicoId: os ? pedido.ordemServicoId! : null, orcamentoId: orcamento ? pedido.orcamentoId! : null,
  };
}

/** Origem do pedido carregado com INCLUDE_PEDIDO (o orçamento dentro de uma OS mostra a OS) */
type Ref = { id: string; numero: string };
export function origemDoPedidoCompleto(p: {
  ordemServico: Ref | null;
  orcamento: { id: string; codigo: string; ordensServico: { ordemServico: Ref }[] } | null;
  projeto?: Ref | null;
}) {
  return origemDoPedido({
    ordemServico: p.ordemServico ? { id: p.ordemServico.id, numero: p.ordemServico.numero } : null,
    orcamento: p.orcamento ? { id: p.orcamento.id, codigo: p.orcamento.codigo, ordensServico: p.orcamento.ordensServico.map((v) => v.ordemServico) } : null,
    projeto: p.projeto ? { id: p.projeto.id, numero: p.projeto.numero } : null,
  });
}

/** Cada item com o que já chegou, das NFs vinculadas e dos recebimentos sem NF */
const itensRecebidos = (p: PedidoCompleto) => p.itens.map((i) => itemComRecebido({ ...i, vinculos: p.vinculos.filter((v) => v.pedidoItemId === i.id) }));

/** Cada NF ligada por item: o valor dela, o que é desta compra e o que está ligado ao todo (outra compra pode dividir a nota) */
function notasDaCompra(p: PedidoCompleto) {
  const valor = (vs: readonly { quantidade: unknown; valorUnitario: unknown }[]) => vs.reduce((s, v) => s + Number(v.quantidade) * Number(v.valorUnitario), 0);
  return [...new Map(p.vinculos.map((v) => [v.nota.id, v.nota])).values()].map((n) => ({
    valorTotal: Number(n.valorTotal), itensDaqui: valor(p.vinculos.filter((v) => v.nota.id === n.id)), itensLigados: valor(n.vinculosPedido),
  }));
}

/** O único recebimento sem NF que vale (nada devolvido). Mais de um, ou com devolução: null */
export function recebimentoUnico(p: Pick<PedidoCompleto, "recebimentos">) {
  const valendo = p.recebimentos.filter((r) => r.itens.some((i) => Number(i.quantidade) - Number(i.quantidadeDevolvida) > 1e-6));
  return valendo.length === 1 && valendo[0].itens.every((i) => Number(i.quantidadeDevolvida) === 0) ? valendo[0] : null;
}

/** A compra que entrou pela nota (concluída, com NF): o que veio da nota não muda na edição, o resto muda */
export const entrouPelaNota = (p: Pick<PedidoCompleto, "status" | "vinculos" | "_count">) => !pedidoEditavel(p.status) && p.status !== "CANCELADO" && pedidoTemNf(p);

/**
 * O TIPO DE MOVIMENTO troca a qualquer hora, até o que a compra fez valer no estoque ou no financeiro (linha 636): depois
 * disso, volta-se atrás desfazendo o que entrou, e não trocando o nome. Null = troca. Uma regra só para a tela e a rota.
 */
export function travaDoMovimento(p: PedidoCompleto): string | null {
  // A nota só se liga depois de lançada: com ela, a mercadoria e a conta já entraram
  if (pedidoTemNf(p)) return "A nota desta compra já foi lançada: o tipo não muda. Desvincule a nota ou use Excluir.";
  const produto = new Set(p.itens.filter((i) => i.produtoId).map((i) => i.id));
  if (p.recebimentos.some((r) => r.itens.some((i) => produto.has(i.pedidoItemId) && Number(i.quantidade) - Number(i.quantidadeDevolvida) > 1e-6))) return "Mercadoria já recebida: o tipo não muda. Para voltar atrás, use Devolver ou Excluir.";
  const conta = p.recebimentos.flatMap((r) => r.contasPagar).find((c) => c.status !== "CANCELADO") ?? p.contasPagar[0];
  return conta ? `Conta a pagar ${conta.numero} já lançada: o tipo não muda. Cancele a conta antes ou use Excluir.` : null;
}

/** Cancelada ou concluída sem NF, e nada valendo: a edição abre só para trocar o tipo */
export const soTrocaOTipo = (p: PedidoCompleto) => !pedidoEditavel(p.status) && !temRecebimentoValendo(p) && !travaDoMovimento(p);

/**
 * Por que a compra não abre na edição (null = abre). A recebida sem NF de uma vez só abre: ao salvar, sai e entra de novo.
 * A que entrou pela nota também abre, com o que veio da nota travado.
 */
export function impedimentoAlterar(p: PedidoCompleto): string | null {
  if (pedidoEditavel(p.status) || soTrocaOTipo(p)) return null;
  if (p.status === "CANCELADO") return "Pedido cancelado. Reabra para editar.";
  if (entrouPelaNota(p)) return null;
  if (!p.recebimentos.length) return "Pedido concluído sem NF. Reabra para editar.";
  if (!recebimentoUnico(p)) return "Compra recebida em partes ou com devolução. Para corrigir, use Devolver.";
  return null;
}

/**
 * O que a tela da compra mostra e edita. Na compra já recebida valem os números do RECEBIMENTO (preço, frete, desconto e
 * parcelas de verdade); antes dele, os combinados no pedido.
 */
export function compraDoPedido(p: PedidoCompleto, u: UsuarioPedido, acesso: PedidoAcesso = p): CompraDoPedidoTela {
  const rec = p.status === "CONCLUIDO" ? recebimentoUnico(p) : null;
  const custos = custosDe(rec ?? p);
  const itens = p.itens.map((i) => ({ quantidade: Number(i.quantidade), valorEstimado: precoDaCompra(p, i) }));
  const { itens: totalItens, total } = totaisDaCompra(itens, custos);
  const contas = rec?.contasPagar.filter((c) => c.status !== "CANCELADO") ?? [];
  const naoAlterar = impedimentoAlterar(p), soTipo = soTrocaOTipo(p);
  const recebidos = itensRecebidos(p), levados = custosLevados(recebimentosParaCustos(p.recebimentos)), combinado = custosDe(p);
  return {
    tipoCompra: p.tipoCompra as TipoCompra, movimento: movimentoDoPedido(p),
    dataCompra: p.dataCompra ? chaveDiaCivil(p.dataCompra) : null, codigoReferencia: p.codigoReferencia,
    categoria: p.categoria, centroCusto: p.centroCusto, conta: p.contaBancaria, formaPagamento: p.formaPagamento, custos,
    parcelas: rec ? contas.map((c) => ({ vencimento: c.dataVencimento ? chaveDiaCivil(c.dataVencimento) : "", valor: Number(c.valorTotal) })) : lerParcelas(p.parcelas),
    gerarFinanceiro: rec ? contas.length > 0 || (total <= 0 && p.gerarFinanceiro) : p.gerarFinanceiro,
    totalItens, total, resumo: resumoDaCompra(recebidos, combinado, levados, valorDasNotas(notasDaCompra(p))), recorrencia: p.recorrencia,
    faltaCustos: custosQueFaltam(combinado, levados),
    previstas: pedidoEditavel(p.status) && p.gerarFinanceiro ? parcelasQueFaltam({ itens: recebidos, custos: combinado, levados, parcelas: p.parcelas, prazo: null }) : [],
    recebidaEm: rec ? { data: chaveDiaBR(rec.data), hora: horaBR(rec.data) } : null,
    podeAlterar: podeEditarPedido(u, acesso) && !naoAlterar && (pedidoEditavel(p.status) || soTipo || podeVincularNf(u)), naoAlterar, pelaNota: entrouPelaNota(p),
    travaMovimento: travaDoMovimento(p), soTipo,
    anexos: p.anexos.map((a) => ({ ...a, criadoEm: a.criadoEm.toISOString() })),
  };
}
/** O preço do item na compra: o do recebimento sem NF que vale ou o estimado */
function precoDaCompra(p: PedidoCompleto, i: PedidoCompleto["itens"][number]): number | null {
  const doRec = p.status === "CONCLUIDO" ? recebimentoUnico(p)?.itens.find((x) => x.pedidoItemId === i.id) : undefined;
  return doRec ? Number(doRec.valorUnitario) : i.valorEstimado == null ? null : Number(i.valorEstimado);
}

/** O pedido como a tela usa (datas em texto, decimais em número) e o que este usuário pode fazer nele; sem os valores para quem não os vê */
export function pedidoParaTela(p: PedidoCompleto, u: UsuarioPedido, acesso: PedidoAcesso = p): PedidoTela {
  const tela = telaCompleta(p, u, acesso);
  return veValoresDoPedido(u, acesso) ? tela : pedidoSemValores(tela);
}
function telaCompleta(p: PedidoCompleto, u: UsuarioPedido, acesso: PedidoAcesso): PedidoTela {
  const recebidos = itensRecebidos(p);
  const notas = new Map<string, NotaDoPedidoTela>();
  for (const v of p.vinculos) {
    const n = notas.get(v.nota.id) ?? {
      notaId: v.nota.id, numero: `${v.nota.numero}/${v.nota.serie}`, emitente: v.nota.emitenteNome,
      dataEmissao: v.nota.dataEmissao.toISOString(), automatico: v.automatico, itens: [],
    };
    n.automatico = n.automatico && v.automatico;
    n.itens.push({ descricao: v.pedidoItem.descricao, quantidade: Number(v.quantidade), unidade: v.pedidoItem.unidade });
    notas.set(v.nota.id, n);
  }
  // A nota vinculada depois de lançar: só documenta, sem itens ligados
  for (const n of p.notasCompra) {
    if (n.lancadaPelaCompra) notas.set(n.id, { notaId: n.id, numero: `${n.numero}/${n.serie}`, emitente: n.emitenteNome, dataEmissao: n.dataEmissao.toISOString(), automatico: false, itens: [], soDocumenta: true });
  }
  return {
    id: p.id, versao: p.atualizadoEm.toISOString(), numero: p.numero, status: p.status as StatusPedido, statusEm: p.statusEm.toISOString(), criadoEm: p.criadoEm.toISOString(),
    prazoNecessario: p.prazoNecessario ? chaveDiaCivil(p.prazoNecessario) : null,
    observacao: p.observacao, motivo: p.motivo, tokenPublico: p.tokenPublico,
    solicitante: p.solicitante, comprador: p.comprador ? { id: p.comprador.id, nome: p.comprador.nome } : null,
    fornecedor: p.fornecedor,
    origem: origemDoPedidoCompleto(p),
    itens: p.itens.map((i, k) => ({
      id: i.id, produtoId: i.produtoId, produtoNome: i.produto?.nome ?? null, descricao: i.descricao, quantidade: Number(i.quantidade), unidade: i.unidade,
      valorEstimado: i.valorEstimado == null ? null : Number(i.valorEstimado), valorReal: i.valorReal == null ? null : Number(i.valorReal),
      recebido: recebidos[k].recebido,
      valorPago: recebidos[k].recebido > 0 ? recebidos[k].valorRecebido / recebidos[k].recebido : recebidos[k].valorReal,
      valorCompra: precoDaCompra(p, i), medida: (i as typeof i & ComMedida).medida ?? null,
    })),
    compra: compraDoPedido(p, u, acesso),
    recebimentos: p.recebimentos.filter((r) => r.observacao !== RECEBIMENTO_DESFEITO).map((r) => ({
      id: r.id, criadoEm: r.criadoEm.toISOString(), data: r.data.toISOString(), usuarioNome: r.usuario?.nome ?? null,
      valorProdutos: Number(r.valorProdutos), frete: Number(r.frete), seguro: Number(r.seguro), impostos: Number(r.impostos),
      outrasDespesas: Number(r.outrasDespesas), desconto: Number(r.desconto), valorTotal: Number(r.valorTotal), observacao: r.observacao,
      itens: r.itens.map((it) => ({
        id: it.id, descricao: it.pedidoItem.descricao, unidade: it.pedidoItem.unidade, quantidade: Number(it.quantidade), devolvido: Number(it.quantidadeDevolvida),
        valorUnitario: Number(it.valorUnitario), custoUnitario: Number(it.custoUnitario),
      })),
      contas: r.contasPagar.map((c) => ({
        id: c.id, numero: c.numero, valorTotal: Number(c.valorTotal), saldoRestante: Number(c.saldoRestante), status: c.status,
        dataVencimento: c.dataVencimento ? c.dataVencimento.toISOString().slice(0, 10) : null,
      })),
    })),
    podeReceber: podeVincularNf(u) && (PEDIDO_ABERTO_PARA_NF as readonly string[]).includes(p.status),
    podeDevolver: podeVincularNf(u),
    eventos: p.eventos.map((e) => ({ id: e.id, tipo: e.tipo, detalhe: e.detalhe, criadoEm: e.criadoEm.toISOString(), usuarioNome: e.usuario?.nome ?? null })),
    notas: [...notas.values()],
    podeEditar: podeEditarPedido(u, acesso) && pedidoEditavel(p.status),
    podeEnviar: podeEnviarPedido(u, p),
    podeDesvincular: podeVincularNf(u),
    podeVincularNaLancada: podeVincularNf(u) && !notas.size && !!p.fornecedorId && !pedidoTemNf(p) && ["CONCLUIDO", "ENTREGUE"].includes(p.status) && temRecebimentoValendo(p),
    podeReabrir: podeEditarPedido(u, acesso) && !pedidoEditavel(p.status),
    naoReabrir: impedimentoReabrir({ status: p.status, temNf: pedidoTemNf(p), recebida: temRecebimentoValendo(p) }),
    podeExcluir: podeEditarPedido(u, acesso) && (podeVincularNf(u) || !temRecebimentoValendo(p)),
    podeDuplicar: podeVincularNf(u),
    podeConcluirSemNf: podeEditarPedido(u, acesso) && !impedimentoConcluirSemNf({ status: p.status, temNf: pedidoTemNf(p) }),
  };
}

/** Algo recebido sem NF que não foi devolvido */
export const temRecebimentoValendo = (p: Pick<PedidoCompleto, "itens">) => p.itens.some((i) => recebidoDoItem({ recebimentos: i.recebimentos }) > 1e-6);

/** O pedido tem NF: algum vínculo por item ou uma nota apontando para ele (decisão D20) */
export const pedidoTemNf = (p: { vinculos: unknown[]; _count?: { notasCompra: number } }) => p.vinculos.length > 0 || (p._count?.notasCompra ?? 0) > 0;
