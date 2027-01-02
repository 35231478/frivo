/**
 * PROJETOS / OBRAS (O-3, PR A) — os materiais da obra no servidor. Nada aqui é um segundo estoque nem um segundo
 * financeiro: tudo é lido do que já existe e gravado pelos fluxos da casa.
 *  - necessidades (aba Materiais): a planilha de custo, o saldo do Estoque, a separação das OS da obra, os pedidos de
 *    compra da obra (`pedidos_compra_interno.projeto_id`), as notas de compra lançadas ligadas à obra
 *    (`notas_compra_itens.projeto_id`) e o consumo nas OS da obra;
 *  - "Solicitar compra dos faltantes": o MESMO fluxo do orçamento (lib/orcamentos/compra-faltantes) — um pedido
 *    Solicitado, idempotente por uma trava por obra; o que falta entra no pedido da obra que ainda
 *    está Solicitado;
 *  - reserva para a obra: a SEPARAÇÃO da OS (lib/estoque/separacao-server) numa OS da obra, sem tela de depósito;
 *  - a nota de compra ligada à obra, inteira ou por item.
 * Tudo filtrado pela empresa. As regras puras estão em lib/projetos/materiais.ts.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { aplicarMedidas, mudarQuantidade } from "@/lib/compras/item-medida-server";
import { temModulo } from "@/lib/modulos/servidor";
import { arred } from "@/lib/estoque/regras";
import { custosMedios } from "@/lib/estoque/custo";
import { ErroSeparacao, separarNaTransacao } from "@/lib/estoque/separacao-server";
import { estimadosDosFaltantes, proximoNumeroPedido, registrarEventoPedido } from "@/lib/compras/pedido-server";
import { pedidoEncerrado } from "@/lib/compras/pedido";
import { recebidoDoItem } from "@/lib/compras/recebimento-calc";
import { planoDaSolicitacao, type Faltante, type PedidoAbertoResumo } from "@/lib/orcamentos/compra-faltantes";
import { chaveDiaBR } from "@/lib/fuso";
import { dataISO } from "@/lib/projetos/regras";
import { ErroProjeto, MSG_PROJETO_INATIVO, MSG_PROJETO_NAO_ENCONTRADO, registrar, type QuemFez } from "@/lib/projetos/servidor";
import {
  descricaoItemMateriais, fimDoHorizonte, necessidadesDaObra, obraAceitaCompra, observacaoDaObra, pendenteDoItem, STATUS_COMPRADO, STATUS_SOLICITADO,
  type Horizonte, type LinhaMaterial, type MovimentoMaterial, type ProdutoMaterial,
} from "@/lib/projetos/materiais";

type Db = Prisma.TransactionClient | typeof prisma;

/** A OS em que ainda se reserva material (a fila de separação usa a mesma regra) */
export const STATUS_OS_FECHADA = ["CONCLUIDA", "CANCELADA"];

/** As OS da obra (com a etapa) */
export async function osDaObraComEtapa(db: Db, empresaId: string, projetoId: string) {
  const l = await db.projetoOs.findMany({
    where: { projetoId, empresaId, ordemServicoId: { not: null } },
    select: { etapaId: true, dataPrevista: true, ordemServico: { select: { id: true, numero: true, chamadoNumero: true, status: true } } },
  });
  return l.filter((x) => x.ordemServico).map((x) => ({ ...x.ordemServico!, etapaId: x.etapaId, dataPrevista: x.dataPrevista }));
}

/**
 * O que veio do estoque e das compras, por produto, para esta obra:
 *  - reservado: separado nas OS da obra e ainda não usado nem devolvido;
 *  - usado (por etapa da OS): a separação consumida + o material de campo fora da separação (a linha ligada à
 *    separação já está no consumido dela: não conta duas vezes);
 *  - solicitado / comprado: o pendente (pedido − vinculado à nota) dos pedidos abertos da obra;
 *  - recebido: os itens das notas lançadas ligados à obra, na unidade do produto (quantidade × fator).
 */
export async function movimentosDaObra(db: Db, empresaId: string, projetoId: string): Promise<MovimentosDaObra> {
  return (await movimentosDasObras(db, empresaId, [projetoId])).get(projetoId)!;
}

type MovimentosDaObra = { movimentos: MovimentoMaterial[]; pedidosAbertos: PedidoAbertoResumo[]; livres: ProdutoMaterial[] };

/**
 * V-01: os movimentos de várias obras com uma leitura de cada fonte (a lista de projetos e o Painel olham todas as obras
 * de uma vez). As contas de cada obra são as mesmas de uma obra sozinha; uma OS ligada a duas obras conta nas duas.
 */
export async function movimentosDasObras(db: Db, empresaId: string, projetoIds: string[]): Promise<Map<string, MovimentosDaObra>> {
  const vinculos = projetoIds.length ? await db.projetoOs.findMany({
    where: { projetoId: { in: projetoIds }, empresaId, ordemServicoId: { not: null } },
    select: { projetoId: true, ordemServicoId: true, etapaId: true },
  }) : [];
  /** Por obra: a etapa de cada OS dela */
  const etapaDaOs = new Map(projetoIds.map((id) => [id, new Map<string, string>()]));
  /** Por OS: as obras em que ela está */
  const obrasDaOs = new Map<string, string[]>();
  for (const v of vinculos) {
    etapaDaOs.get(v.projetoId)!.set(v.ordemServicoId!, v.etapaId ?? "");
    obrasDaOs.set(v.ordemServicoId!, [...new Set([...(obrasDaOs.get(v.ordemServicoId!) ?? []), v.projetoId])]);
  }
  const osIds = [...obrasDaOs.keys()];
  const [materiais, campo, pedidos, recebidos] = await Promise.all([
    osIds.length ? db.osMaterial.findMany({
      where: { ordemServicoId: { in: osIds }, produtoId: { not: null } },
      select: { ordemServicoId: true, produtoId: true, quantidadeSeparada: true, quantidadeConsumida: true, quantidadeDevolvida: true, estadoSeparacao: true },
    }) : Promise.resolve([]),
    osIds.length ? db.atividadeMaterial.findMany({
      where: { empresaId, ordemServicoId: { in: osIds }, removidoEm: null, osMaterialId: null },
      select: { ordemServicoId: true, produtoId: true, descricao: true, unidade: true, quantidade: true },
    }) : Promise.resolve([]),
    projetoIds.length ? db.pedidoCompraInterno.findMany({
      where: { empresaId, projetoId: { in: projetoIds } }, orderBy: { criadoEm: "desc" },
      select: { id: true, numero: true, status: true, projetoId: true, itens: { select: { id: true, produtoId: true, quantidade: true, vinculos: { select: { quantidade: true } }, recebimentos: { select: { quantidade: true, quantidadeDevolvida: true } } } } },
    }) : Promise.resolve([]),
    projetoIds.length ? db.notaCompraItem.findMany({
      where: { projetoId: { in: projetoIds }, produtoId: { not: null }, nota: { empresaId, status: "LANCADA", lancadaPelaCompra: false } },
      select: { projetoId: true, produtoId: true, quantidade: true, fatorConversao: true },
    }) : Promise.resolve([]),
  ]);

  await aplicarMedidas(db, pedidos.flatMap((p) => p.itens));
  const resultado = new Map<string, MovimentosDaObra>();
  for (const projetoId of projetoIds) {
    const etapas = etapaDaOs.get(projetoId)!;
    const daObra = (osId: string) => etapas.has(osId);
    const por = new Map<string, MovimentoMaterial>();
    const de = (id: string) => { let m = por.get(id); if (!m) { m = { produtoId: id, reservado: 0, solicitado: 0, comprado: 0, recebido: 0, usado: {}, reservadoPor: {} }; por.set(id, m); } return m; };
    const somarUsado = (m: MovimentoMaterial, osId: string, q: number) => { const k = etapas.get(osId) ?? ""; m.usado![k] = arred((m.usado![k] ?? 0) + q); };
    for (const x of materiais) {
      if (!daObra(x.ordemServicoId)) continue;
      const m = de(x.produtoId!);
      if (x.estadoSeparacao === "SEPARADO" || x.estadoSeparacao === "CONSUMIDO") {
        const q = Math.max(0, Number(x.quantidadeSeparada) - Number(x.quantidadeConsumida) - Number(x.quantidadeDevolvida));
        const k = etapas.get(x.ordemServicoId) ?? "";
        m.reservado = arred(m.reservado! + q);
        m.reservadoPor![k] = arred((m.reservadoPor![k] ?? 0) + q);
      }
      if (Number(x.quantidadeConsumida) > 0) somarUsado(m, x.ordemServicoId, Number(x.quantidadeConsumida));
    }
    // O material digitado em campo (fora do catálogo) entra pela descrição: é sempre "Não previsto"
    const livres = new Map<string, ProdutoMaterial>();
    for (const x of campo) {
      if (!daObra(x.ordemServicoId)) continue;
      let chave = x.produtoId;
      if (!chave) {
        chave = `texto:${x.descricao.trim().toLowerCase()}`;
        if (!livres.has(chave)) livres.set(chave, { id: chave, nome: x.descricao.trim(), unidade: x.unidade || "un", codigo: null, controlaEstoque: false, saldo: null });
      }
      somarUsado(de(chave), x.ordemServicoId, Number(x.quantidade));
    }
    const abertos = pedidos.filter((p) => p.projetoId === projetoId && !pedidoEncerrado(p.status));
    for (const p of abertos) {
      const campoDe = (STATUS_SOLICITADO as readonly string[]).includes(p.status) ? "solicitado" : (STATUS_COMPRADO as readonly string[]).includes(p.status) ? "comprado" : null;
      if (!campoDe) continue;
      for (const i of p.itens) {
        if (!i.produtoId) continue;
        const m = de(i.produtoId);
        m[campoDe] = arred(m[campoDe]! + pendenteDoItem(i.quantidade, recebidoDoItem(i)));
      }
    }
    // O que chegou sem nota nos pedidos da obra (até do pedido já encerrado), menos o devolvido
    for (const p of pedidos) {
      if (p.projetoId !== projetoId) continue;
      for (const i of p.itens) {
        const q = i.produtoId ? recebidoDoItem({ recebimentos: i.recebimentos }) : 0;
        if (q > 0) { const m = de(i.produtoId!); m.recebido = arred(m.recebido! + q); }
      }
    }
    for (const x of recebidos) {
      if (x.projetoId !== projetoId) continue;
      const m = de(x.produtoId!); m.recebido = arred(m.recebido! + Number(x.quantidade) * Number(x.fatorConversao));
    }
    // O resumo dos pedidos abertos (para o "acrescentar" no pedido Solicitado): o pendente de cada item
    const pedidosAbertos: PedidoAbertoResumo[] = abertos.map((p) => ({
      id: p.id, numero: p.numero, status: p.status,
      itens: p.itens.map((i) => ({ produtoId: i.produtoId, quantidade: pendenteDoItem(i.quantidade, recebidoDoItem(i)) })),
    }));
    resultado.set(projetoId, { movimentos: [...por.values()], pedidosAbertos, livres: [...livres.values()] });
  }
  return resultado;
}

/** Os itens previstos (planilha de custo, produto do catálogo, fora a mão de obra) de cada obra, na ordem da planilha */
async function itensPrevistosDasObras(db: Db, empresaId: string, projetoIds: string[]) {
  const itens = projetoIds.length ? await db.projetoItem.findMany({
    where: { projetoId: { in: projetoIds }, empresaId, planilha: "CUSTO", produtoId: { not: null }, pessoas: null },
    orderBy: [{ capitulo: { ordem: "asc" } }, { ordem: "asc" }],
    select: { projetoId: true, produtoId: true, etapaId: true, quantidade: true },
  }) : [];
  return new Map(projetoIds.map((id) => [id, itens.filter((i) => i.projetoId === id)]));
}

/** Os produtos previstos e os usados fora da planilha (o "Não previsto"), de uma vez para todas as obras */
async function produtosDosMateriais(db: Db, empresaId: string, ids: string[]) {
  const catalogo = [...new Set(ids.filter((x) => !x.startsWith("texto:")))];
  return catalogo.length ? db.produto.findMany({ where: { empresaId, id: { in: catalogo } }, select: { id: true, nome: true, unidade: true, codigo: true, controlaEstoque: true, saldo: true } }) : [];
}

type ObraDosMateriais = { dataInicio: Date | null; etapas: { id: string; nome: string; ordem: number; dataInicio: Date | null }[] };
type ItemLido = { produtoId: string | null; etapaId: string | null; quantidade: unknown };
type ProdutoLido = Awaited<ReturnType<typeof produtosDosMateriais>>[number];

/** As linhas da aba Materiais de uma obra, com o que já foi lido (a mesma conta para uma obra e para o lote) */
function linhasDaObra(p: ObraDosMateriais, itens: ItemLido[], m: MovimentosDaObra, produtos: Map<string, ProdutoLido>, estoque: boolean, fimHorizonte: string | null) {
  const ids = new Set([...itens.map((i) => i.produtoId!), ...m.movimentos.map((x) => x.produtoId).filter((x) => !x.startsWith("texto:"))]);
  return necessidadesDaObra(
    itens.map((i) => ({ produtoId: i.produtoId!, etapaId: i.etapaId, quantidade: i.quantidade })),
    p.etapas.map((e) => ({ id: e.id, nome: e.nome, ordem: e.ordem, dataInicio: dataISO(e.dataInicio) })),
    [...ids].map((id) => produtos.get(id)).filter((x): x is ProdutoLido => !!x)
      .map((x) => ({ id: x.id, nome: x.nome, unidade: x.unidade, codigo: x.codigo, controlaEstoque: estoque && x.controlaEstoque, saldo: estoque ? Number(x.saldo) : null })),
    m.movimentos,
    { fimHorizonte, inicioObra: dataISO(p.dataInicio), livres: m.livres },
  );
}

/** A obra tem material previsto (a aba Materiais só aparece com ele) */
export async function obraTemMaterial(empresaId: string, projetoId: string): Promise<boolean> {
  return (await prisma.projetoItem.count({ where: { projetoId, empresaId, planilha: "CUSTO", produtoId: { not: null }, pessoas: null } })) > 0;
}

export interface MateriaisDaObra {
  linhas: LinhaMaterial[];
  etapas: { id: string; nome: string }[];
  /** As OS da obra em que ainda se reserva (abertas), na ordem do dia previsto */
  osAbertas: { id: string; numero: string; etapaId: string | null; data: string | null }[];
  estoque: boolean;
  compras: boolean;
  horizonte: Horizonte;
  /** O-3 (PR B): o separado para as OS da obra que não foi usado (a devolver ao estoque) */
  sobras: SobraObra[];
}

export interface SobraObra { materialId: string; osId: string; osNumero: string; osStatus: string; etapaId: string | null; produtoId: string; descricao: string; unidade: string; quantidade: number }

/** O que sobrou do separado nas OS da obra: a sobra depois do consumo, ou todo o separado sem consumo (o fim da etapa) */
async function sobrasDaObra(db: Db, empresaId: string, projetoId: string): Promise<SobraObra[]> {
  const os = await osDaObraComEtapa(db, empresaId, projetoId);
  if (!os.length) return [];
  const de = new Map(os.map((o) => [o.id, o]));
  const mats = await db.osMaterial.findMany({
    where: { ordemServicoId: { in: os.map((o) => o.id) }, produtoId: { not: null }, estadoSeparacao: { in: ["SEPARADO", "CONSUMIDO"] } },
    select: { id: true, ordemServicoId: true, produtoId: true, descricao: true, unidade: true, quantidadeSeparada: true, quantidadeConsumida: true, quantidadeDevolvida: true },
    orderBy: [{ ordemServicoId: "asc" }, { ordem: "asc" }],
  });
  return mats.map((m) => {
    const o = de.get(m.ordemServicoId)!;
    return {
      materialId: m.id, osId: o.id, osNumero: o.chamadoNumero ?? o.numero, osStatus: o.status, etapaId: o.etapaId, produtoId: m.produtoId!, descricao: m.descricao, unidade: m.unidade,
      quantidade: arred(Number(m.quantidadeSeparada) - Number(m.quantidadeConsumida) - Number(m.quantidadeDevolvida)),
    };
  }).filter((s) => s.quantidade > 0);
}

/** As necessidades da aba Materiais (sem nenhum custo: quem vê a obra vê as quantidades) */
/** O-6 (PR C): o horizonte dos alertas da obra — as etapas que começam até daqui a 7 dias */
export const HORIZONTE_SEMANA = 1;

export async function materiaisDaObra(empresaId: string, projetoId: string, horizonte: Horizonte | typeof HORIZONTE_SEMANA, agora = new Date(), db: Db = prisma): Promise<MateriaisDaObra> {
  const p = await db.projeto.findFirst({
    where: { id: projetoId, empresaId },
    select: { id: true, dataInicio: true, etapas: { orderBy: { ordem: "asc" }, select: { id: true, nome: true, ordem: true, dataInicio: true } } },
  });
  if (!p) throw new ErroProjeto(null, MSG_PROJETO_NAO_ENCONTRADO, 404);
  const [itensPor, estoque, compras, movimentosPor, os, sobras] = await Promise.all([
    itensPrevistosDasObras(db, empresaId, [projetoId]), temModulo(empresaId, "estoque"), temModulo(empresaId, "compras"),
    movimentosDasObras(db, empresaId, [projetoId]), osDaObraComEtapa(db, empresaId, projetoId), sobrasDaObra(db, empresaId, projetoId),
  ]);
  const itens = itensPor.get(projetoId)!;
  const m = movimentosPor.get(projetoId)!;
  const produtos = await produtosDosMateriais(db, empresaId, [...itens.map((i) => i.produtoId!), ...m.movimentos.map((x) => x.produtoId)]);
  const linhas = linhasDaObra(p, itens, m, new Map(produtos.map((x) => [x.id, x])), estoque, fimDoHorizonte(chaveDiaBR(agora), horizonte));
  const osAbertas = os.filter((o) => !STATUS_OS_FECHADA.includes(o.status))
    .map((o) => ({ id: o.id, numero: o.chamadoNumero ?? o.numero, etapaId: o.etapaId, data: o.dataPrevista ? chaveDiaBR(o.dataPrevista) : null }))
    .sort((a, b) => (a.data ?? "9999").localeCompare(b.data ?? "9999") || a.numero.localeCompare(b.numero));
  return { linhas, etapas: p.etapas.map((e) => ({ id: e.id, nome: e.nome })), osAbertas, estoque, compras, horizonte: horizonte === HORIZONTE_SEMANA ? 0 : horizonte, sobras };
}

/**
 * V-01: quantos materiais faltam em cada obra para as etapas que começam até daqui a 7 dias (o alerta da lista de
 * projetos e do Painel). A mesma conta da aba Materiais, com uma leitura de cada fonte para todas as obras.
 */
export async function faltasDaSemanaDasObras(empresaId: string, projetoIds: string[], agora = new Date()): Promise<Map<string, number>> {
  if (!projetoIds.length) return new Map();
  const [obras, itensPor, estoque, movimentosPor] = await Promise.all([
    prisma.projeto.findMany({
      where: { empresaId, id: { in: projetoIds } },
      select: { id: true, dataInicio: true, etapas: { orderBy: { ordem: "asc" }, select: { id: true, nome: true, ordem: true, dataInicio: true } } },
    }),
    itensPrevistosDasObras(prisma, empresaId, projetoIds), temModulo(empresaId, "estoque"), movimentosDasObras(prisma, empresaId, projetoIds),
  ]);
  const ids = [...itensPor.values()].flat().map((i) => i.produtoId!).concat([...movimentosPor.values()].flatMap((m) => m.movimentos.map((x) => x.produtoId)));
  const produtos = new Map((await produtosDosMateriais(prisma, empresaId, ids)).map((x) => [x.id, x]));
  const fim = fimDoHorizonte(chaveDiaBR(agora), HORIZONTE_SEMANA);
  return new Map(obras.map((o) => [o.id, linhasDaObra(o, itensPor.get(o.id)!, movimentosPor.get(o.id)!, produtos, estoque, fim).filter((l) => l.faltaHorizonte > 0).length]));
}

/* ───────── Solicitar compra dos faltantes ───────── */

export type ResultadoCompraObra =
  | { ok: true; acao: "criado" | "acrescentado" | "nada"; pedido: { id: string; numero: string } | null; pedidos: { id: string; numero: string }[]; itens: number }
  | { ok: false; status: number; erro: string };

export const MSG_NADA_FALTA = "Nenhum material da obra está faltando.";

/**
 * Cria (ou completa) o pedido de compra do que falta para a obra no horizonte escolhido. O mesmo fluxo do orçamento: o
 * pedido nasce Solicitado, ligado à obra, com a observação de origem e, para quem vê custo de compra (`comCusto`), o valor estimado. Clicar de novo não duplica:
 * a falta já desconta o que está a caminho nos pedidos da obra, e uma trava por obra põe dois cliques em fila.
 */
export async function solicitarCompraDaObra(empresaId: string, quem: QuemFez, projetoId: string, horizonte: Horizonte, agora = new Date(), comCusto = false): Promise<ResultadoCompraObra> {
  const executar = () => prisma.$transaction(async (tx): Promise<ResultadoCompraObra> => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`compra-obra:${projetoId}`}))`;
    const obra = await tx.projeto.findFirst({ where: { id: projetoId, empresaId }, select: { id: true, numero: true, ativo: true, situacao: true } });
    if (!obra) return { ok: false, status: 404, erro: MSG_PROJETO_NAO_ENCONTRADO };
    if (!obra.ativo) return { ok: false, status: 409, erro: MSG_PROJETO_INATIVO };
    if (!obraAceitaCompra(obra.situacao)) return { ok: false, status: 409, erro: "Obra encerrada ou cancelada: não há compra a solicitar." };
    const m = await materiaisDaObra(empresaId, projetoId, horizonte, agora, tx);
    const { pedidosAbertos } = await movimentosDaObra(tx, empresaId, projetoId);
    const faltantes: Faltante[] = m.linhas.filter((l) => l.faltaHorizonte > 0).map((l) => ({
      produtoId: l.produtoId, descricao: l.descricao, unidade: l.unidade, necessario: l.previsto, disponivel: l.emEstoque ?? 0,
      falta: l.faltaHorizonte, solicitado: l.solicitado, aSolicitar: l.faltaHorizonte,
      pedidos: pedidosAbertos.filter((p) => p.itens.some((i) => i.produtoId === l.produtoId)).map((p) => ({ id: p.id, numero: p.numero, status: p.status })),
    }));
    if (!faltantes.length) {
      const comMaterial = pedidosAbertos.filter((p) => p.itens.some((i) => Number(i.quantidade) > 0)).map((p) => ({ id: p.id, numero: p.numero }));
      if (!comMaterial.length) return { ok: false, status: 400, erro: MSG_NADA_FALTA };
      return { ok: true, acao: "nada", pedido: comMaterial[0], pedidos: comMaterial, itens: 0 };
    }
    const plano = planoDaSolicitacao(faltantes, pedidosAbertos);
    const estimados = await estimadosDosFaltantes(tx, empresaId, plano.acao === "nada" ? [] : plano.itens, comCusto);
    const textoItens = (itens: { descricao: string; quantidade: number; unidade: string }[]) => itens.map((i) => `${i.descricao} ${String(i.quantidade).replace(".", ",")} ${i.unidade}`).join("; ");
    if (plano.acao === "acrescentar") {
      const pedido = await tx.pedidoCompraInterno.findUniqueOrThrow({ where: { id: plano.pedidoId }, select: { id: true, numero: true, itens: { select: { id: true, produtoId: true, quantidade: true } } } });
      await aplicarMedidas(tx, pedido.itens);
      for (const it of plano.itens) {
        const existente = pedido.itens.find((i) => i.produtoId === it.produtoId);
        if (existente) await mudarQuantidade(tx, empresaId, existente.id, Number(existente.quantidade) + it.quantidade);
        else await tx.pedidoCompraItem.create({ data: { pedidoId: pedido.id, produtoId: it.produtoId, descricao: it.descricao, quantidade: it.quantidade, unidade: it.unidade, valorEstimado: estimados.valor(it.produtoId) } });
      }
      await registrarEventoPedido({ empresaId, pedidoId: pedido.id, tipo: "EDITADO", usuarioId: quem.usuarioId, detalhe: `Faltantes da obra ${obra.numero}: ${plano.itens.map((i) => `${i.descricao} +${i.quantidade} ${i.unidade}`).join("; ")}${estimados.origem}`.slice(0, 1000) }, tx);
      await registrar(tx, empresaId, projetoId, quem, "COMPRA_SOLICITADA", `${pedido.numero}: ${textoItens(plano.itens)}`.slice(0, 1000));
      return { ok: true, acao: "acrescentado", pedido: { id: pedido.id, numero: pedido.numero }, pedidos: [{ id: pedido.id, numero: pedido.numero }], itens: plano.itens.length };
    }
    if (plano.acao === "nada") return { ok: true, acao: "nada", pedido: plano.pedidos[0] ?? null, pedidos: plano.pedidos, itens: 0 };
    const numero = await proximoNumeroPedido(empresaId, tx);
    const pedido = await tx.pedidoCompraInterno.create({
      data: {
        empresaId, numero, projetoId, solicitanteId: quem.usuarioId, status: "SOLICITADO", observacao: observacaoDaObra(obra.numero, horizonte),
        itens: { create: plano.itens.map((i) => ({ produtoId: i.produtoId, descricao: i.descricao, quantidade: i.quantidade, unidade: i.unidade, valorEstimado: estimados.valor(i.produtoId) })) },
      },
      select: { id: true, numero: true },
    });
    await registrarEventoPedido({ empresaId, pedidoId: pedido.id, tipo: "CRIADO", usuarioId: quem.usuarioId, detalhe: `${plano.itens.length} ${plano.itens.length === 1 ? "item" : "itens"} · faltantes da obra ${obra.numero}${estimados.origem}`.slice(0, 1000) }, tx);
    await registrar(tx, empresaId, projetoId, quem, "COMPRA_SOLICITADA", `${pedido.numero}: ${textoItens(plano.itens)}`.slice(0, 1000));
    return { ok: true, acao: "criado", pedido, pedidos: [pedido], itens: plano.itens.length };
  }, { timeout: 60_000, maxWait: 20_000 });
  // Dois pedidos de origens diferentes ao mesmo tempo podem disputar o número: tenta de novo (como o do orçamento)
  for (let tentativa = 0; ; tentativa++) {
    try { return await executar(); }
    catch (e) { if (tentativa >= 2 || (e as { code?: string })?.code !== "P2002") throw e; }
  }
}

/* ───────── Reserva para a obra (a separação da OS) ───────── */

/**
 * Reserva material para a obra numa OS dela: o material entra na OS (no item "Materiais da obra OBR-N", de valor zero
 * — a obra é cobrada pelas medições) e é SEPARADO pelo fluxo do Estoque, na mesma transação. Dali em diante é a
 * separação de sempre: aparece na OS e no "O que levar" do técnico, o uso em campo abate a reserva, a sobra volta pela
 * devolução, e desfazer é na própria separação da OS. Saldo que não cobre não trava (volta o aviso, como na separação).
 */
export async function reservarParaObra(empresaId: string, projetoId: string, quem: QuemFez, d: ReservaDaObra) {
  try {
    return await prisma.$transaction((tx) => reservarNaTransacao(tx, empresaId, projetoId, quem, d), { timeout: 60_000, maxWait: 20_000 });
  } catch (e) {
    if (e instanceof ErroSeparacao) throw new ErroProjeto("quantidade", e.message, 400);
    throw e;
  }
}
export interface ReservaDaObra { produtoId: string; ordemServicoId: string; quantidade: number }

/** A mesma reserva dentro de uma transação já aberta (D-55: a etapa inteira de uma vez) */
export async function reservarNaTransacao(tx: Prisma.TransactionClient, empresaId: string, projetoId: string, quem: QuemFez, d: ReservaDaObra) {
  const obra = await tx.projeto.findFirst({ where: { id: projetoId, empresaId }, select: { id: true, numero: true, ativo: true } });
  if (!obra) throw new ErroProjeto(null, MSG_PROJETO_NAO_ENCONTRADO, 404);
  if (!obra.ativo) throw new ErroProjeto(null, MSG_PROJETO_INATIVO, 409);
  const vinc = await tx.projetoOs.findFirst({
    where: { projetoId, empresaId, ordemServicoId: d.ordemServicoId },
    select: { etapa: { select: { nome: true } }, ordemServico: { select: { id: true, numero: true, chamadoNumero: true, status: true } } },
  });
  if (!vinc?.ordemServico) throw new ErroProjeto("ordemServicoId", "A OS não é desta obra.", 404);
  if (STATUS_OS_FECHADA.includes(vinc.ordemServico.status)) throw new ErroProjeto("ordemServicoId", "A OS já foi concluída ou cancelada.", 409);
  const osId = vinc.ordemServico.id;
  const produto = await tx.produto.findFirst({ where: { id: d.produtoId, empresaId }, select: { id: true, nome: true, unidade: true, controlaEstoque: true } });
  if (!produto) throw new ErroProjeto("produtoId", "Produto não encontrado. Atualize a página.", 404);
  if (!produto.controlaEstoque) throw new ErroProjeto("produtoId", "O produto não controla estoque: não há o que reservar.", 400);
  // Uma trava por OS: duas reservas juntas não criam dois itens "Materiais da obra"
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`reserva-obra:${osId}`}))`;
  const descricao = descricaoItemMateriais(obra.numero);
  let item = await tx.osItemOrcamento.findFirst({ where: { ordemServicoId: osId, descricao, servicoId: null, produtoId: null, materialId: null }, select: { id: true } });
  if (!item) {
    const ultimo = await tx.osItemOrcamento.findFirst({ where: { ordemServicoId: osId }, orderBy: { ordem: "desc" }, select: { ordem: true } });
    item = await tx.osItemOrcamento.create({
      data: { ordemServicoId: osId, tipo: "SERVICO", descricao, quantidade: 1, valorUnitario: 0, valorTotal: 0, valorBase: 0, valorManual: true, ordem: (ultimo?.ordem ?? -1) + 1 },
      select: { id: true },
    });
  }
  // O material deste produto no item, ainda separável (o devolvido ou consumido fica como está: nasce outro)
  let mat = await tx.osMaterial.findFirst({
    where: { osItemId: item.id, produtoId: produto.id, OR: [{ estadoSeparacao: null }, { estadoSeparacao: "SEPARADO" }] },
    select: { id: true, quantidade: true, quantidadeSeparada: true },
  });
  if (!mat) {
    const custo = (await custosMedios(empresaId, [produto.id], tx)).get(produto.id) ?? null;
    const ordem = await tx.osMaterial.count({ where: { osItemId: item.id } });
    mat = await tx.osMaterial.create({
      data: {
        ordemServicoId: osId, osItemId: item.id, produtoId: produto.id, descricao: produto.nome, unidade: produto.unidade || "un", comportamento: "INCLUSO_NO_SERVICO",
        quantidade: 0, valorVendaUnit: 0, custoUnit: custo, origem: "AVULSO", ordem,
      },
      select: { id: true, quantidade: true, quantidadeSeparada: true },
    });
  }
  const alvo = arred(Number(mat.quantidadeSeparada) + d.quantidade);
  await tx.osMaterial.update({ where: { id: mat.id }, data: { quantidade: arred(Math.max(Number(mat.quantidade), alvo)) } });
  const feito = await separarNaTransacao(tx, empresaId, osId, quem.usuarioId, [{ id: mat.id, quantidade: alvo }]);
  const numeroOs = vinc.ordemServico.chamadoNumero ?? vinc.ordemServico.numero;
  await registrar(tx, empresaId, projetoId, quem, "MATERIAL_RESERVADO",
    `${String(d.quantidade).replace(".", ",")} ${produto.unidade || "un"} de ${produto.nome} para a OS ${numeroOs}${vinc.etapa ? ` (${vinc.etapa.nome})` : ""}`);
  return { avisos: feito?.avisos ?? [], os: { id: osId, numero: numeroOs } };
}

/* ───────── A nota de compra ligada à obra ───────── */

/** As obras ativas da empresa para ligar uma nota (a lista do campo Obra) */
export async function obrasParaLigar(empresaId: string) {
  const l = await prisma.projeto.findMany({
    where: { empresaId, ativo: true, situacao: { notIn: ["CANCELADO", "ENCERRADO"] } }, orderBy: { numero: "desc" },
    select: { id: true, numero: true, titulo: true },
  });
  return l.map((p) => ({ id: p.id, rotulo: `${p.numero} — ${p.titulo}` }));
}

/** A obra de cada item da nota (para a tela da nota) */
export async function obraDosItensDaNota(empresaId: string, notaId: string) {
  const itens = await prisma.notaCompraItem.findMany({
    where: { notaId, nota: { empresaId } }, orderBy: { numeroItem: "asc" },
    select: { id: true, numeroItem: true, descricaoFornecedor: true, quantidade: true, unidade: true, projetoId: true, projeto: { select: { numero: true, titulo: true } } },
  });
  return itens.map((i) => ({ id: i.id, numeroItem: i.numeroItem, descricao: i.descricaoFornecedor, quantidade: Number(i.quantidade), unidade: i.unidade, projetoId: i.projetoId, obra: i.projeto ? `${i.projeto.numero} — ${i.projeto.titulo}` : null }));
}

/**
 * Liga (ou desliga) itens da nota de compra a uma obra: a nota inteira (a tela manda todos os itens) ou item a item.
 * A obra precisa ser desta empresa; a trilha de cada obra que ganhou ou perdeu item registra a nota.
 */
export async function ligarNotaAObra(empresaId: string, notaId: string, itens: { id: string; projetoId: string | null }[], quem: QuemFez) {
  return prisma.$transaction(async (tx) => {
    const nota = await tx.notaCompra.findFirst({ where: { id: notaId, empresaId }, select: { id: true, numero: true, serie: true, fornecedor: { select: { nome: true } }, itens: { select: { id: true, projetoId: true } } } });
    if (!nota) throw new ErroProjeto(null, "Nota não encontrada. Atualize a página.", 404);
    const atual = new Map(nota.itens.map((i) => [i.id, i.projetoId]));
    const k = itens.findIndex((i) => !atual.has(i.id));
    if (k >= 0) throw new ErroProjeto(`itens.${k}.id`, "Item não pertence a esta nota.", 404);
    const obras = [...new Set(itens.map((i) => i.projetoId).filter((x): x is string => !!x))];
    const validas = new Map((obras.length ? await tx.projeto.findMany({ where: { empresaId, id: { in: obras } }, select: { id: true, ativo: true } }) : []).map((o) => [o.id, o.ativo]));
    const j = itens.findIndex((i) => i.projetoId && !validas.has(i.projetoId));
    if (j >= 0) throw new ErroProjeto(`itens.${j}.projetoId`, MSG_PROJETO_NAO_ENCONTRADO, 404);
    const ganhou = new Map<string, number>(), perdeu = new Map<string, number>();
    for (const i of itens) {
      const antes = atual.get(i.id) ?? null;
      if (antes === i.projetoId) continue;
      if (i.projetoId && validas.get(i.projetoId) === false) throw new ErroProjeto(`itens.${itens.indexOf(i)}.projetoId`, MSG_PROJETO_INATIVO, 409);
      await tx.notaCompraItem.update({ where: { id: i.id }, data: { projetoId: i.projetoId } });
      if (i.projetoId) ganhou.set(i.projetoId, (ganhou.get(i.projetoId) ?? 0) + 1);
      if (antes) perdeu.set(antes, (perdeu.get(antes) ?? 0) + 1);
    }
    const nomeNota = `NF ${nota.numero}/${nota.serie} (${nota.fornecedor.nome})`;
    const qtd = (n: number) => (n === 1 ? "1 item" : `${n} itens`);
    for (const [id, n] of ganhou) await registrar(tx, empresaId, id, quem, "NOTA_LIGADA", `${nomeNota}: ${n === nota.itens.length ? "a nota inteira" : qtd(n)}`);
    for (const [id, n] of perdeu) await registrar(tx, empresaId, id, quem, "NOTA_DESLIGADA", `${nomeNota}: ${qtd(n)}`);
    return { mudou: ganhou.size + perdeu.size > 0 };
  });
}

/* ───────── Sobras de volta ao estoque (O-3, PR B) ───────── */

/**
 * Devolve ao estoque as sobras escolhidas (o fim da etapa ou da obra), pela devolução da OS (E4.3), OS por OS. O separado
 * que ainda não teve consumo informado ganha o consumo do que foi usado (zero) antes, como na tela da OS. A trilha da
 * obra registra o que voltou. Material de fora da obra é recusado.
 */
export async function devolverSobras(empresaId: string, projetoId: string, quem: QuemFez, materialIds: string[]) {
  const obra = await prisma.projeto.findFirst({ where: { id: projetoId, empresaId }, select: { id: true } });
  if (!obra) throw new ErroProjeto(null, MSG_PROJETO_NAO_ENCONTRADO, 404);
  const sobras = await sobrasDaObra(prisma, empresaId, projetoId);
  const escolhidas = sobras.filter((s) => materialIds.includes(s.materialId));
  if (escolhidas.length !== new Set(materialIds).size) throw new ErroProjeto("materiais", "Há material que não é sobra desta obra. Recarregue a página.", 409);
  const { consumirMateriais } = await import("@/lib/estoque/consumo-server");
  const { devolverMateriais } = await import("@/lib/estoque/devolucao-server");
  const porOs = new Map<string, SobraObra[]>();
  for (const s of escolhidas) porOs.set(s.osId, [...(porOs.get(s.osId) ?? []), s]);
  const feitos: string[] = [];
  const avisos: string[] = [];
  try {
    for (const [osId, l] of porOs) {
      const semConsumo = await prisma.osMaterial.findMany({ where: { id: { in: l.map((s) => s.materialId) }, estadoSeparacao: "SEPARADO" }, select: { id: true } });
      const cancelada = l[0].osStatus === "CANCELADA";
      if (semConsumo.length && !cancelada) await consumirMateriais(empresaId, osId, quem.usuarioId, semConsumo.map((m) => ({ id: m.id, quantidade: 0 })));
      const r = await devolverMateriais(empresaId, osId, quem.usuarioId, l.map((s) => s.materialId));
      avisos.push(...(r?.avisos ?? []));
      for (const s of l) feitos.push(`${String(s.quantidade).replace(".", ",")} ${s.unidade} de ${s.descricao} (OS ${s.osNumero})`);
    }
  } catch (e) {
    if (e instanceof ErroSeparacao) throw new ErroProjeto("materiais", e.message, 400);
    throw e;
  } finally {
    if (feitos.length) await registrar(prisma, empresaId, projetoId, quem, "SOBRA_DEVOLVIDA", feitos.join("; ").slice(0, 1000));
  }
  return { devolvidos: feitos.length, avisos };
}
