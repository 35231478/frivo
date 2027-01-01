/**
 * Frente F, item 3: PEDIDO DE COMPRA RECORRENTE no servidor (regras puras em lib/compras/recorrencia).
 *
 * - salvar: cria ou edita a regra (fornecedor e produtos da empresa e ativos; comprador com acesso a Compras).
 * - gerarAgora: gera um pedido já, sem mexer na próxima data.
 * - processarRecorrencias (o cron do dia): para cada regra que vence, primeiro avança a próxima data só se ela ainda
 *   for a mesma (a trava contra dois crons ao mesmo tempo), depois cria o pedido, tudo na mesma transação.
 * O pedido gerado é um pedido como os outros ("Solicitado", número da empresa, histórico "Pedido criado") e aponta
 * para a regra (recorrencia_id).
 */
import { falhaNaRotina } from "@/lib/rotinas/servidor";
import { ficouParaDepois, temTempo } from "@/lib/rotinas/tempo";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { soEmUso } from "@/lib/rotinas/servidor";
import { chaveDiaBR, diaCivilDeChave } from "@/lib/fuso";
import { empresasComModulo } from "@/lib/modulos/servidor";
import { compradorValido, proximoNumeroPedido, registrarEventoPedido } from "@/lib/compras/pedido-server";
import { validarRefEmpresa, validarRefsEmpresa, respostaRefEmpresa } from "@/lib/ref-empresa";
import { ErroMedida, aplicarMedidasDaRegra, itensParaGravar, medidaNoCreate, medidaParaCopiar, type ComMedida } from "@/lib/compras/item-medida-server";
import type { MedidaCompra } from "@/lib/compras/item-medida";
import { lerParcelas, parcelasParaTotal, totaisDaCompra } from "@/lib/compras/movimento";
import { somarDias } from "@/lib/compras/parcelas";
import { JANELA_DINHEIRO_MS, msgRepetida } from "@/lib/ao-mesmo-tempo/repetida";
import { diaBaseDaRegra, proximaDepoisDe, venceHoje, type DadosRecorrencia, type Frequencia } from "@/lib/compras/recorrencia";

export class ErroRecorrencia extends Error { constructor(readonly status: number, msg: string, readonly repetida = false) { super(msg); } }

const dia = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

const SELECT_REGRA = {
  id: true, nome: true, fornecedorId: true, compradorId: true, solicitanteId: true, motivo: true, observacao: true, frequencia: true, intervalo: true,
  proximaEm: true, diaBase: true, fimEm: true, ativo: true, ultimaGeradaEm: true, criadoEm: true,
  fornecedor: { select: { id: true, nome: true } },
  itens: { orderBy: { ordem: "asc" }, select: { id: true, produtoId: true, descricao: true, quantidade: true, unidade: true, valorEstimado: true } },
  pedidos: { orderBy: { criadoEm: "desc" }, take: 1, select: { id: true, numero: true, criadoEm: true } },
  _count: { select: { pedidos: true } },
} satisfies Prisma.PedidoCompraRecorrenciaSelect;

type RegraDb = Prisma.PedidoCompraRecorrenciaGetPayload<{ select: typeof SELECT_REGRA }>;

export interface RecorrenciaTela {
  id: string; nome: string; fornecedor: { id: string; nome: string } | null; compradorId: string | null; motivo: string | null; observacao: string | null;
  frequencia: Frequencia; intervalo: number; proximaEm: string; /** O dia do mês da regra (31 continua 31 depois de fevereiro) */ diaBase: number | null; fimEm: string | null; ativo: boolean; ultimaGeradaEm: string | null;
  itens: { produtoId: string | null; descricao: string; quantidade: number; unidade: string; valorEstimado: number | null; /** Comprado em outra unidade (1 rolo = 15 m) */ medida?: MedidaCompra | null }[];
  /** O dia em que a regra foi criada */ desde: string;
  pedidos: number; ultimoPedido: { id: string; numero: string; criadoEm: string } | null;
}

const paraTela = (r: RegraDb): RecorrenciaTela => ({
  id: r.id, nome: r.nome, fornecedor: r.fornecedor, compradorId: r.compradorId, motivo: r.motivo, observacao: r.observacao,
  frequencia: r.frequencia as Frequencia, intervalo: r.intervalo, proximaEm: dia(r.proximaEm)!, diaBase: r.diaBase, fimEm: dia(r.fimEm), ativo: r.ativo,
  ultimaGeradaEm: r.ultimaGeradaEm?.toISOString() ?? null,
  itens: r.itens.map((i) => ({
    produtoId: i.produtoId, descricao: i.descricao, quantidade: Number(i.quantidade), unidade: i.unidade, valorEstimado: i.valorEstimado == null ? null : Number(i.valorEstimado),
    ...((i as ComMedida).medida && { medida: (i as ComMedida).medida }),
  })),
  desde: chaveDiaBR(r.criadoEm), pedidos: r._count.pedidos, ultimoPedido: r.pedidos[0] ? { id: r.pedidos[0].id, numero: r.pedidos[0].numero, criadoEm: r.pedidos[0].criadoEm.toISOString() } : null,
});

export async function listarRecorrencias(empresaId: string): Promise<RecorrenciaTela[]> {
  const regras = await prisma.pedidoCompraRecorrencia.findMany({ where: { empresaId }, orderBy: [{ ativo: "desc" }, { proximaEm: "asc" }, { nome: "asc" }], select: SELECT_REGRA });
  await aplicarMedidasDaRegra(prisma, regras.flatMap((r) => r.itens));
  return regras.map(paraTela);
}

/** A regra como está gravada, na forma do que a tela manda (lib/ao-mesmo-tempo/config) */
export async function recorrenciaGravada(empresaId: string, id: string) {
  const r = await prisma.pedidoCompraRecorrencia.findFirst({ where: { id, empresaId }, select: SELECT_REGRA });
  if (!r) throw new ErroRecorrencia(404, "Pedido recorrente não encontrado. Atualize a página.");
  await aplicarMedidasDaRegra(prisma, r.itens);
  const { fornecedor, ...t } = paraTela(r);
  return { ...t, fornecedorId: fornecedor?.id ?? null };
}

async function regraSalva(tx: Prisma.TransactionClient, empresaId: string, id: string) {
  const r = await tx.pedidoCompraRecorrencia.findUniqueOrThrow({ where: { id, empresaId }, select: SELECT_REGRA });
  await aplicarMedidasDaRegra(tx, r.itens);
  return paraTela(r);
}

/** Cria (sem id) ou edita a regra. Devolve a regra para a tela. */
export async function salvarRecorrencia(
  empresaId: string, usuarioId: string, d: DadosRecorrencia, id?: string,
  /** Cadastro único, fase 2: marca a etiqueta Fornecedor de quem era só Cliente, depois das conferências; devolve o id */
  fornecedorAoGravar?: () => Promise<string | null>,
): Promise<RecorrenciaTela> {
  try {
    await validarRefsEmpresa("produto", d.itens.map((i) => i.produtoId), empresaId, "Produto", { novoAtivo: true });
    await validarRefEmpresa("fornecedor", d.fornecedorId || null, empresaId, "Fornecedor", { novoAtivo: true });
  } catch (e) {
    const r = respostaRefEmpresa(e);
    if (r) throw new ErroRecorrencia(r.status, ((await r.json().catch(() => ({}))) as { erro?: string }).erro ?? "Referência inválida. Atualize a página e tente de novo.");
    throw e;
  }
  if (!(await compradorValido(empresaId, d.compradorId))) throw new ErroRecorrencia(400, "O comprador precisa ser um usuário ativo com acesso a Compras.");
  if (fornecedorAoGravar) d = { ...d, fornecedorId: await fornecedorAoGravar() };
  const dados = {
    nome: d.nome, fornecedorId: d.fornecedorId || null, compradorId: d.compradorId || null, motivo: d.motivo?.trim() || null, observacao: d.observacao?.trim() || null,
    frequencia: d.frequencia, intervalo: d.intervalo, proximaEm: diaCivilDeChave(d.proximaEm)!, fimEm: diaCivilDeChave(d.fimEm ?? null), ativo: d.ativo,
  };
  const comMedida = await itensParaGravar(prisma, empresaId, d.itens).catch((e) => { throw e instanceof ErroMedida ? new ErroRecorrencia(400, `Item ${e.item + 1}: ${e.message}`) : e; });
  const itens = comMedida.map((i, ordem) => ({ empresaId, ...medidaNoCreate(empresaId, i.medida), produtoId: i.produtoId || null, descricao: i.descricao, quantidade: i.quantidade, unidade: i.unidade, valorEstimado: i.valorEstimado, ordem }));
  return prisma.$transaction(async (tx) => {
    if (id) {
      const atual = await tx.pedidoCompraRecorrencia.findFirst({ where: { id, empresaId }, select: { id: true, proximaEm: true, diaBase: true } });
      if (!atual) throw new ErroRecorrencia(404, "Pedido recorrente não encontrado. Atualize a página.");
      // a mesma data: a regra do dia 31 que está em 28/02 continua do dia 31; data trocada: vale o dia dela
      const diaBase = diaBaseDaRegra(d.proximaEm, dia(atual.proximaEm) === d.proximaEm ? atual.diaBase : null);
      await tx.pedidoCompraRecorrenciaItem.deleteMany({ where: { recorrenciaId: id } });
      await tx.pedidoCompraRecorrencia.update({ where: { id }, data: { ...dados, diaBase, itens: { create: itens } } });
      return regraSalva(tx, empresaId, id);
    }
    const nova = await tx.pedidoCompraRecorrencia.create({ data: { empresaId, solicitanteId: usuarioId, criadoPorId: usuarioId, ...dados, diaBase: diaBaseDaRegra(d.proximaEm, null), itens: { create: itens } }, select: { id: true } });
    return regraSalva(tx, empresaId, nova.id);
  });
}

/** Pausar ou retomar (nada é apagado) */
export async function ativarRecorrencia(empresaId: string, id: string, ativo: boolean) {
  const r = await prisma.pedidoCompraRecorrencia.updateMany({ where: { id, empresaId }, data: { ativo } });
  if (!r.count) throw new ErroRecorrencia(404, "Pedido recorrente não encontrado. Atualize a página.");
}

/** Excluir a regra: os itens saem junto; os pedidos que ela já gerou continuam na lista, como compras avulsas */
export async function excluirRecorrencia(empresaId: string, id: string) {
  const r = await prisma.pedidoCompraRecorrencia.deleteMany({ where: { id, empresaId } });
  if (!r.count) throw new ErroRecorrencia(404, "Pedido recorrente não encontrado. Atualize a página.");
}

type RegraParaGerar = Pick<RegraDb, "id" | "nome" | "fornecedorId" | "compradorId" | "solicitanteId" | "motivo" | "observacao" | "itens">;

/**
 * O que a tela da compra gravou no último pedido da regra (tipo, classificação, custos, pagamento), com as datas andando o
 * mesmo tanto. A repetição da Compra nasce como Pedido: só entra no estoque quando chegar. Regra antiga: nada a copiar.
 */
async function comoAUltima(tx: Prisma.TransactionClient, empresaId: string, r: RegraParaGerar) {
  const u = await tx.pedidoCompraInterno.findFirst({
    where: { empresaId, recorrenciaId: r.id, movimento: { not: null }, status: { not: "CANCELADO" } }, orderBy: { criadoEm: "desc" },
    select: {
      tipoCompra: true, movimento: true, dataCompra: true, prazoNecessario: true, criadoEm: true, categoriaId: true, centroCustoId: true, contaBancariaId: true, formaPagamento: true,
      frete: true, seguro: true, impostos: true, outrasDespesas: true, desconto: true, parcelas: true, gerarFinanceiro: true,
    },
  });
  if (!u) return null;
  const hoje = chaveDiaBR(new Date()), base = u.dataCompra ? dia(u.dataCompra)! : chaveDiaBR(u.criadoEm);
  const dias = Math.round((Date.parse(hoje) - Date.parse(base)) / 86_400_000);
  const { total } = totaisDaCompra(r.itens.map((i) => ({ quantidade: Number(i.quantidade), valorEstimado: i.valorEstimado == null ? null : Number(i.valorEstimado) })),
    { frete: Number(u.frete), seguro: Number(u.seguro), impostos: Number(u.impostos), outrasDespesas: Number(u.outrasDespesas), desconto: Number(u.desconto) });
  const { criadoEm: _criado, dataCompra: _data, prazoNecessario, parcelas, ...resto } = u;
  return {
    ...resto, movimento: u.movimento === "COTACAO" ? "COTACAO" : "PEDIDO", ...(u.movimento === "COTACAO" && { status: "COTANDO" as const }),
    dataCompra: diaCivilDeChave(hoje), prazoNecessario: prazoNecessario ? diaCivilDeChave(somarDias(dia(prazoNecessario)!, dias)) : null,
    parcelas: parcelasParaTotal(lerParcelas(parcelas).map((p) => ({ ...p, vencimento: somarDias(p.vencimento, dias) })), total) as unknown as Prisma.InputJsonValue,
  };
}

/** Cria o pedido da regra (dentro da transação recebida) */
async function criarPedidoDaRegra(tx: Prisma.TransactionClient, empresaId: string, r: RegraParaGerar, quem: string | null, comoGerou: string) {
  if (!r.itens.length) throw new ErroRecorrencia(400, "A regra não tem itens.");
  const [fornecedorOk, solicitante] = await Promise.all([
    r.fornecedorId ? tx.fornecedor.findFirst({ where: { id: r.fornecedorId, empresaId, ativo: true }, select: { id: true } }) : null,
    tx.usuario.findFirst({ where: { id: quem ?? r.solicitanteId, empresaId }, select: { id: true } }),
  ]);
  if (!solicitante) throw new ErroRecorrencia(409, "O solicitante deste pedido recorrente não existe mais: edite a regra.");
  await aplicarMedidasDaRegra(tx, r.itens);
  const numero = await proximoNumeroPedido(empresaId, tx);
  const compra = await comoAUltima(tx, empresaId, r);
  const pedido = await tx.pedidoCompraInterno.create({
    data: {
      empresaId, numero, solicitanteId: solicitante.id, compradorId: r.compradorId, fornecedorId: fornecedorOk?.id ?? null, status: "SOLICITADO",
      motivo: r.motivo || `Pedido recorrente: ${r.nome}`, observacao: r.observacao, recorrenciaId: r.id, ...compra,
      itens: { create: r.itens.map((i) => ({ produtoId: i.produtoId, descricao: i.descricao, quantidade: i.quantidade, unidade: i.unidade, valorEstimado: i.valorEstimado, ...medidaNoCreate(empresaId, medidaParaCopiar(i)) })) },
    },
    select: { id: true, numero: true },
  });
  await registrarEventoPedido({ empresaId, pedidoId: pedido.id, tipo: "CRIADO", usuarioId: quem, detalhe: `${r.itens.length} ${r.itens.length === 1 ? "item" : "itens"} · ${comoGerou} “${r.nome}”` }, tx);
  return pedido;
}

/** "Gerar agora": um pedido já, sem mudar a próxima data. O segundo em menos de um dia só entra com a confirmação */
export async function gerarAgora(empresaId: string, usuarioId: string, id: string, confirmarRepetida = false) {
  return prisma.$transaction(async (tx) => {
    // Duas pessoas (ou dois cliques) em fila: a segunda vê o pedido que a primeira gerou
    await tx.$executeRaw`SELECT id FROM pedidos_compra_recorrencia WHERE id = ${id} AND empresa_id = ${empresaId} FOR UPDATE`;
    const r = await tx.pedidoCompraRecorrencia.findFirst({ where: { id, empresaId }, select: SELECT_REGRA });
    if (!r) throw new ErroRecorrencia(404, "Pedido recorrente não encontrado. Atualize a página.");
    const recente = confirmarRepetida ? null : await tx.pedidoCompraInterno.findFirst({
      where: { empresaId, recorrenciaId: id, status: { not: "CANCELADO" }, criadoEm: { gte: new Date(Date.now() - JANELA_DINHEIRO_MS) } },
      orderBy: { criadoEm: "desc" }, select: { numero: true, criadoEm: true, solicitante: { select: { nome: true } } },
    });
    if (recente) throw new ErroRecorrencia(409, msgRepetida(`Pedido ${recente.numero}`, recente.solicitante?.nome, recente.criadoEm), true);
    const pedido = await criarPedidoDaRegra(tx, empresaId, r, usuarioId, "gerado agora pelo pedido recorrente");
    await tx.pedidoCompraRecorrencia.update({ where: { id }, data: { ultimaGeradaEm: new Date() } });
    return pedido;
  });
}

/**
 * O cron do dia: gera o pedido de cada regra que vence até hoje (dia de Brasília) e avança a próxima data para depois
 * de hoje. Uma regra com erro (ex.: o solicitante saiu) não para as outras.
 */
export async function processarRecorrencias(agora: Date = new Date(), empresaId?: string) {
  const hoje = chaveDiaBR(agora);
  const candidatas = await prisma.pedidoCompraRecorrencia.findMany({
    where: { ativo: true, proximaEm: { lte: diaCivilDeChave(hoje)! }, ...(empresaId && { empresaId }) },
    select: { ...SELECT_REGRA, empresaId: true },
  });
  const resumo = { geradas: 0, puladas: 0, erros: [] as { id: string; erro: string }[] };
  // Empresa com o módulo Compras desligado: a regra espera (volta a gerar quando religar, sem acumular pedidos)
  const ligadas = new Set(await empresasComModulo(await soEmUso(candidatas.map((r) => r.empresaId), agora), "compras"));
  for (const r of candidatas) {
    if (!ligadas.has(r.empresaId)) { resumo.puladas++; continue; }
    const proximaEm = dia(r.proximaEm)!;
    if (!temTempo()) { ficouParaDepois(); continue; }
    if (!venceHoje({ ativo: r.ativo, proximaEm, fimEm: dia(r.fimEm) }, hoje)) { resumo.puladas++; continue; }
    const diaBase = diaBaseDaRegra(proximaEm, r.diaBase);
    const nova = proximaDepoisDe(proximaEm, hoje, r.frequencia as Frequencia, r.intervalo, diaBase);
    try {
      const gerou = await prisma.$transaction(async (tx) => {
        const trava = await tx.pedidoCompraRecorrencia.updateMany({
          where: { id: r.id, ativo: true, proximaEm: r.proximaEm },
          data: { proximaEm: diaCivilDeChave(nova)!, diaBase, ultimaGeradaEm: agora },
        });
        if (trava.count !== 1) return false;
        await criarPedidoDaRegra(tx, r.empresaId, r, null, "gerado pelo pedido recorrente");
        return true;
      });
      if (gerou) resumo.geradas++; else resumo.puladas++;
    } catch (e) {
      resumo.erros.push({ id: r.id, erro: e instanceof Error ? e.message : String(e) });
      await falhaNaRotina(r.empresaId, e);
    }
  }
  return resumo;
}
