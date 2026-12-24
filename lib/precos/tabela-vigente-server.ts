/**
 * Frente F (item 1): a tabela de preço que vale num documento e os preços dela, num lugar só (lib/precos/tabela-vigente
 * tem a regra). Usado por /api/clientes/[id]/tabela-preco (orçamento, OS, medição), pela trava de preço de tabela e
 * pelo preço do serviço ao adicionar na OS. Tudo filtrado pela empresa.
 *
 * Qual tabela: a do CONTRATO, quando o documento é de um contrato que tem tabela; senão a do CLIENTE. A escolhida
 * precisa VALER (ativa, publicada, na vigência); se não vale, o documento fica com o catálogo e a tela avisa. Não cai
 * de uma tabela para outra: o contrato com tabela fora da vigência não volta para a tabela do cliente.
 */
import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hojeBrasilia, motivoNaoVale, precoNaTabela, regraDaTabela, type MotivoNaoVale, type PrecoNaTabela, type RegraTabela } from "@/lib/precos/tabela-vigente";

type Db = PrismaClient | Prisma.TransactionClient;

const SELECT_TABELA = {
  id: true, nome: true, tipo: true, precosBloqueados: true, ativo: true, rascunho: true,
  vigenciaInicio: true, vigenciaFim: true, regraPercentual: true, regraValor: true, regraAplicaEm: true, regraArredondamento: true,
} as const;

/** A linha da tabela com o preço de hoje do catálogo (a base do desconto %) */
const SELECT_ITEM = {
  servicoId: true, produtoId: true, valorFinal: true, tipoPreco: true, descontoPercent: true, bloqueado: true,
  servico: { select: { valorPadrao: true } }, produto: { select: { valorPadrao: true } },
} as const;

type LinhaTabela = Prisma.TabelaPrecoGetPayload<{ select: typeof SELECT_TABELA }>;

/** O preço de um item no documento: o da tabela (linha ou regra), o tipo do item e a marca antiga "bloqueado" da linha */
export type PrecoDoDocumento = PrecoNaTabela & { tipo: "SERVICO" | "PRODUTO"; bloqueado: boolean };

export interface TabelaDoDocumento {
  /** A tabela ligada (do contrato ou do cliente), valendo ou não; null = nenhuma ligada */
  ligada: LinhaTabela | null;
  origem: "CONTRATO" | "CLIENTE" | null;
  /** Por que a ligada não vale hoje (null = vale) */
  motivo: MotivoNaoVale | null;
  /** A tabela do CLIENTE (ativa ou não): decide os itens "exclusivos" que a busca oferece (lib/precos/catalogo-cliente) */
  tabelaDoClienteId: string | null;
}

/** A tabela ligada ao documento e se ela vale hoje */
export async function tabelaDoDocumento(
  empresaId: string, ref: { clienteId?: string | null; contratoId?: string | null }, db: Db = prisma, dia: string = hojeBrasilia(),
): Promise<TabelaDoDocumento> {
  const [cliente, contrato] = await Promise.all([
    ref.clienteId ? db.cliente.findFirst({ where: { id: ref.clienteId, empresaId }, select: { tabelaPrecoId: true } }) : null,
    // O contrato só conta se for do mesmo cliente (com cliente informado)
    ref.contratoId ? db.contrato.findFirst({ where: { id: ref.contratoId, empresaId, ...(ref.clienteId && { clienteId: ref.clienteId }) }, select: { tabelaPrecoId: true } }) : null,
  ]);
  const tabelaDoClienteId = cliente?.tabelaPrecoId ?? null;
  const origem = contrato?.tabelaPrecoId ? "CONTRATO" as const : tabelaDoClienteId ? "CLIENTE" as const : null;
  const id = contrato?.tabelaPrecoId ?? tabelaDoClienteId;
  const ligada = id ? await db.tabelaPreco.findFirst({ where: { id, empresaId }, select: SELECT_TABELA }) : null;
  return { ligada, origem: ligada ? origem : null, motivo: ligada ? motivoNaoVale(ligada, dia) : null, tabelaDoClienteId };
}

/**
 * Os preços de uma tabela que vale, por id do serviço/produto: as linhas dela e, com regra automática, todo item ATIVO
 * do catálogo sem linha (o preço do catálogo mais o percentual).
 */
export async function precosDaTabela(empresaId: string, tabela: LinhaTabela, db: Db = prisma): Promise<Map<string, PrecoDoDocumento>> {
  const regra: RegraTabela | null = regraDaTabela(tabela);
  const linhas = await db.tabelaPrecoItem.findMany({
    where: { tabelaId: tabela.id }, select: SELECT_ITEM,
  });
  const mapa = new Map<string, PrecoDoDocumento>();
  for (const l of linhas) {
    const tipo = l.servicoId ? "SERVICO" as const : "PRODUTO" as const;
    const id = l.servicoId ?? l.produtoId;
    const p = precoNaTabela({ tipo, valorCatalogo: Number((l.servico ?? l.produto)?.valorPadrao ?? 0) }, l, null);
    if (id && p) mapa.set(id, { ...p, tipo, bloqueado: l.bloqueado });
  }
  if (regra) {
    const [servicos, produtos] = await Promise.all([
      regra.aplicaEm !== "PRODUTOS" ? db.servico.findMany({ where: { empresaId, ativo: true }, select: { id: true, valorPadrao: true } }) : [],
      regra.aplicaEm !== "SERVICOS" ? db.produto.findMany({ where: { empresaId, ativo: true }, select: { id: true, valorPadrao: true } }) : [],
    ]);
    const pelaRegra = (tipo: "SERVICO" | "PRODUTO", x: { id: string; valorPadrao: unknown }) => {
      if (mapa.has(x.id)) return;
      const p = precoNaTabela({ tipo, valorCatalogo: x.valorPadrao == null ? 0 : Number(x.valorPadrao) }, null, regra);
      if (p) mapa.set(x.id, { ...p, tipo, bloqueado: false });
    };
    for (const s of servicos) pelaRegra("SERVICO", s);
    for (const p of produtos) pelaRegra("PRODUTO", p);
  }
  return mapa;
}

/** O que vale num documento: a tabela ligada, se vale, e os preços dela (vazio = catálogo) */
export async function precosDoDocumento(
  empresaId: string, ref: { clienteId?: string | null; contratoId?: string | null }, db: Db = prisma, dia?: string,
) {
  const doc = await tabelaDoDocumento(empresaId, ref, db, dia);
  const precos = doc.ligada && !doc.motivo ? await precosDaTabela(empresaId, doc.ligada, db) : new Map<string, PrecoDoDocumento>();
  return { ...doc, precos };
}

/**
 * Os preços de alguns itens no documento (o mesmo resultado de `precosDoDocumento`, sem carregar o catálogo inteiro):
 * a linha de cada item na tabela que vale ou a regra automática (só item ativo, como na lista completa).
 */
export async function precosDosItens(
  empresaId: string, ref: { clienteId?: string | null; contratoId?: string | null },
  itens: readonly { tipo: "SERVICO" | "PRODUTO"; id: string }[], db: Db = prisma, dia?: string,
): Promise<Map<string, PrecoDoDocumento>> {
  const mapa = new Map<string, PrecoDoDocumento>();
  if (!itens.length || (!ref.clienteId && !ref.contratoId)) return mapa;
  const doc = await tabelaDoDocumento(empresaId, ref, db, dia);
  if (!doc.ligada || doc.motivo) return mapa;
  const servicoIds = [...new Set(itens.filter((i) => i.tipo === "SERVICO").map((i) => i.id))];
  const produtoIds = [...new Set(itens.filter((i) => i.tipo === "PRODUTO").map((i) => i.id))];
  const linhas = await db.tabelaPrecoItem.findMany({
    where: { tabelaId: doc.ligada.id, OR: [{ servicoId: { in: servicoIds } }, { produtoId: { in: produtoIds } }] },
    select: SELECT_ITEM,
  });
  for (const l of linhas) {
    const tipo = l.servicoId ? "SERVICO" as const : "PRODUTO" as const;
    const id = l.servicoId ?? l.produtoId;
    const p = precoNaTabela({ tipo, valorCatalogo: Number((l.servico ?? l.produto)?.valorPadrao ?? 0) }, l, null);
    if (id && p) mapa.set(id, { ...p, tipo, bloqueado: l.bloqueado });
  }
  const regra = regraDaTabela(doc.ligada);
  if (!regra) return mapa;
  const faltaS = servicoIds.filter((id) => !mapa.has(id));
  const faltaP = produtoIds.filter((id) => !mapa.has(id));
  const [servicos, produtos] = await Promise.all([
    faltaS.length ? db.servico.findMany({ where: { empresaId, ativo: true, id: { in: faltaS } }, select: { id: true, valorPadrao: true } }) : [],
    faltaP.length ? db.produto.findMany({ where: { empresaId, ativo: true, id: { in: faltaP } }, select: { id: true, valorPadrao: true } }) : [],
  ]);
  for (const [tipo, lista] of [["SERVICO", servicos], ["PRODUTO", produtos]] as const) {
    for (const x of lista) {
      const p = precoNaTabela({ tipo, valorCatalogo: x.valorPadrao == null ? 0 : Number(x.valorPadrao) }, null, regra);
      if (p) mapa.set(x.id, { ...p, tipo, bloqueado: false });
    }
  }
  return mapa;
}
