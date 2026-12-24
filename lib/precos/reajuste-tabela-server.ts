/**
 * Reajuste em massa da tabela de preço — a parte do servidor (regras em lib/precos/reajuste-tabela): ler os itens,
 * gravar o lote (tabela_preco_reajustes, com o antes e o depois) e desfazer SÓ o último lote (PJ4.2, decisão 18).
 */
import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { registrarPrecos } from "@/lib/auditoria/trilha-server";
import { mudou } from "@/lib/auditoria/trilha";
import {
  erroDoPedido, planoDeDesfazer, previaDoReajuste,
  type ItemDaTabela, type LinhaReajuste, type PlanoDesfazer, type TipoPreco, type TipoReajuste,
} from "@/lib/precos/reajuste-tabela";
import { calcularValorFinalTabela } from "@/lib/tabela-preco-helpers";

type Db = PrismaClient | Prisma.TransactionClient;
type Falha = { ok: false; status: number; erro: string };
const falha = (status: number, erro: string): Falha => ({ ok: false, status, erro });
const num = (v: unknown) => (v == null ? null : Number(v));

/** Uma mudança de preços por vez na mesma tabela: o editor, o reajuste e o desfazer esperam um pelo outro */
export async function travarTabela(tx: Prisma.TransactionClient, empresaId: string, tabelaId: string): Promise<void> {
  await tx.$queryRaw`SELECT "id" FROM "tabelas_preco" WHERE "id" = ${tabelaId} AND "empresa_id" = ${empresaId} FOR UPDATE`;
}

/** Os itens da tabela como estão agora (null = a tabela não é desta empresa) */
export async function itensDaTabela(empresaId: string, tabelaId: string, db: Db = prisma): Promise<ItemDaTabela[] | null> {
  const t = await db.tabelaPreco.findFirst({
    where: { id: tabelaId, empresaId },
    select: { itens: { select: {
      id: true, servicoId: true, produtoId: true, tipoPreco: true, valorFixo: true, descontoPercent: true, valorFinal: true,
      servico: { select: { nome: true, valorPadrao: true } }, produto: { select: { nome: true, valorPadrao: true } },
    } } },
  });
  if (!t) return null;
  return t.itens
    .map((i) => {
      const valorPadrao = Number((i.servico ?? i.produto)?.valorPadrao ?? 0);
      return {
        id: i.id, servicoId: i.servicoId, produtoId: i.produtoId, tipoPreco: i.tipoPreco as TipoPreco,
        valorFixo: num(i.valorFixo), descontoPercent: num(i.descontoPercent),
        // Desconto %: o reajuste parte do preço que vale hoje, não do gravado quando a tabela foi salva (caçada PC5-1)
        valorFinal: i.tipoPreco === "DESCONTO_PERCENTUAL" ? calcularValorFinalTabela(i.tipoPreco, null, num(i.descontoPercent), valorPadrao) : Number(i.valorFinal),
        descricao: (i.servico ?? i.produto)?.nome ?? "(item removido)", valorPadrao,
      };
    })
    .sort((a, b) => a.descricao.localeCompare(b.descricao, "pt-BR"));
}

/** Só o último reajuste se desfaz; desfeito ele, nada mais até o próximo reajuste */
export const MSG_SEM_REAJUSTE_PARA_DESFAZER = "Só o último reajuste pode ser desfeito, e não há um para desfazer nesta tabela.";

const REPETIDO_MS = 15_000;
export const MSG_REAJUSTE_REPETIDO = "Este reajuste acabou de ser aplicado nesta tabela. Confira os preços antes de aplicar outro.";

export interface ResumoLote { id: string; tipo: string; valor: number; motivo: string; criadoEm: Date; usuarioNome: string | null; itens: number }

/**
 * O lote que o "Desfazer reajuste" desfaz: SÓ o último aplicado, e só se ele ainda não foi desfeito (PJ4.2, decisão
 * 18). Desfeito o último, o anterior NÃO vira desfazível: antes, desfazer de novo ia em cadeia até o primeiro. O
 * histórico dos lotes fica todo gravado.
 */
async function loteAtivo(empresaId: string, tabelaId: string, db: Db) {
  const ultimo = await db.tabelaPrecoReajuste.findFirst({ where: { empresaId, tabelaPrecoId: tabelaId }, orderBy: [{ criadoEm: "desc" }, { id: "desc" }] });
  return ultimo && !ultimo.desfeitoEm ? ultimo : null;
}

export async function ultimoReajuste(empresaId: string, tabelaId: string, db: Db = prisma): Promise<ResumoLote | null> {
  const l = await loteAtivo(empresaId, tabelaId, db);
  if (!l) return null;
  const u = l.usuarioId ? await db.usuario.findFirst({ where: { id: l.usuarioId }, select: { nome: true } }) : null;
  return { id: l.id, tipo: l.tipo, valor: Number(l.valor), motivo: l.motivo, criadoEm: l.criadoEm, usuarioNome: u?.nome ?? null, itens: (l.itens as unknown as LinhaReajuste[]).length };
}

/** Cada item reajustado, na ficha do produto ou serviço, com o preço final de antes e de depois */
async function precosNaTrilha(o: { empresaId: string; usuarioId: string | null; tabelaId: string }, tx: Prisma.TransactionClient, acao: string, itens: { itemId: string | null; antes: number; depois: number }[], motivo?: string) {
  const t = await tx.tabelaPreco.findFirst({ where: { id: o.tabelaId, empresaId: o.empresaId }, select: { nome: true } });
  await registrarPrecos({
    empresaId: o.empresaId, usuarioId: o.usuarioId, acao, nome: t?.nome,
    itens: itens.flatMap((i) => {
      const m = i.itemId && mudou("Preço", i.antes, i.depois, "moeda");
      return m ? [{ itemId: i.itemId!, mudancas: [m, motivo ? `Motivo: ${motivo}` : ""] }] : [];
    }),
  }, tx);
}

/**
 * Reajustar: `previa` = só a conta (nada gravado); sem ela, grava os preços novos e o lote, na mesma transação.
 */
export async function reajustarTabela(o: {
  empresaId: string; usuarioId: string | null; tabelaId: string;
  corpo: { tipo?: unknown; valor?: unknown; itemIds?: unknown; motivo?: unknown; previa?: unknown };
}): Promise<{ ok: true; previa: boolean; linhas: LinhaReajuste[]; loteId?: string } | Falha> {
  const c = o.corpo;
  const previa = c.previa !== false;
  // Na prévia o motivo ainda pode estar em branco; para aplicar, é obrigatório
  const erro = erroDoPedido({ tipo: c.tipo, valor: c.valor, itemIds: c.itemIds ?? undefined, motivo: previa ? undefined : (c.motivo ?? "") });
  if (erro) return falha(400, erro);
  const pedido = { tipo: c.tipo as TipoReajuste, valor: Number(c.valor), itemIds: (c.itemIds as string[] | undefined) ?? null };

  return prisma.$transaction(async (tx) => {
    if (!previa) await travarTabela(tx, o.empresaId, o.tabelaId);
    const itens = await itensDaTabela(o.empresaId, o.tabelaId, tx);
    if (!itens) return falha(404, "Tabela de preço não encontrada. Atualize a página.");
    // O clique repetido: o mesmo reajuste, da mesma pessoa, segundos depois, somaria 10% sobre 10%
    if (!previa) {
      const ultimo = await loteAtivo(o.empresaId, o.tabelaId, tx);
      if (ultimo && ultimo.usuarioId === o.usuarioId && ultimo.tipo === pedido.tipo && Number(ultimo.valor) === pedido.valor
        && ultimo.motivo === String(c.motivo).trim() && Date.now() - ultimo.criadoEm.getTime() < REPETIDO_MS) return falha(409, MSG_REAJUSTE_REPETIDO);
    }
    const p = previaDoReajuste(itens, pedido);
    if (!p.ok) return falha(400, p.erro);
    if (previa) return { ok: true as const, previa: true, linhas: p.linhas };
    for (const l of p.linhas) {
      await tx.tabelaPrecoItem.update({ where: { id: l.itemId }, data: { tipoPreco: l.depois.tipoPreco, valorFixo: l.depois.valorFixo, descontoPercent: l.depois.descontoPercent, valorFinal: l.depois.valorFinal } });
    }
    const lote = await tx.tabelaPrecoReajuste.create({ data: {
      empresaId: o.empresaId, tabelaPrecoId: o.tabelaId, usuarioId: o.usuarioId, tipo: pedido.tipo, valor: pedido.valor,
      motivo: String(c.motivo).trim(), itens: p.linhas as unknown as Prisma.InputJsonValue,
    } });
    await precosNaTrilha(o, tx, "Reajustou o preço na tabela",
      p.linhas.map((l) => ({ itemId: l.servicoId ?? l.produtoId, antes: l.antes.valorFinal, depois: l.depois.valorFinal })), String(c.motivo).trim());
    return { ok: true as const, previa: false, linhas: p.linhas, loteId: lote.id };
  }, { timeout: 20_000 });
}

/**
 * Desfazer o último lote: volta o antes de cada item que está como o lote deixou; os outros (editados à mão depois)
 * ficam (e voltam no aviso). `previa`: só o plano. Marca o lote como desfeito (quem e quando) mesmo que nenhum item
 * volte. Depois disso não há o que desfazer até o próximo reajuste (o anterior não volta a ser desfazível).
 */
export async function desfazerReajuste(o: { empresaId: string; usuarioId: string | null; tabelaId: string; previa: boolean }):
  Promise<{ ok: true; previa: boolean; lote: { id: string; tipo: string; valor: number; motivo: string; criadoEm: Date }; plano: PlanoDesfazer } | Falha> {
  return prisma.$transaction(async (tx) => {
    if (!o.previa) await travarTabela(tx, o.empresaId, o.tabelaId);
    const itens = await itensDaTabela(o.empresaId, o.tabelaId, tx);
    if (!itens) return falha(404, "Tabela de preço não encontrada. Atualize a página.");
    const lote = await loteAtivo(o.empresaId, o.tabelaId, tx);
    if (!lote) return falha(409, MSG_SEM_REAJUSTE_PARA_DESFAZER);
    const plano = planoDeDesfazer(lote.itens as unknown as LinhaReajuste[], itens);
    const resumo = { id: lote.id, tipo: lote.tipo, valor: Number(lote.valor), motivo: lote.motivo, criadoEm: lote.criadoEm };
    if (o.previa) return { ok: true as const, previa: true, lote: resumo, plano };
    // Marca primeiro, condicionado a "ainda não desfeito": dois cliques ao mesmo tempo não desfazem duas vezes
    const marcado = await tx.tabelaPrecoReajuste.updateMany({ where: { id: lote.id, desfeitoEm: null }, data: { desfeitoEm: new Date(), desfeitoPorId: o.usuarioId } });
    if (!marcado.count) return falha(409, "Este reajuste já foi desfeito.");
    for (const v of plano.voltam) {
      await tx.tabelaPrecoItem.update({ where: { id: v.itemId }, data: { tipoPreco: v.preco.tipoPreco, valorFixo: v.preco.valorFixo, descontoPercent: v.preco.descontoPercent, valorFinal: v.preco.valorFinal } });
    }
    const atual = new Map(itens.map((i) => [i.id, i]));
    await precosNaTrilha(o, tx, "Desfez o reajuste na tabela", plano.voltam.flatMap((v) => {
      const i = atual.get(v.itemId);
      return i ? [{ itemId: i.servicoId ?? i.produtoId, antes: i.valorFinal, depois: v.preco.valorFinal }] : [];
    }));
    return { ok: true as const, previa: false, lote: resumo, plano };
  }, { timeout: 20_000 });
}
