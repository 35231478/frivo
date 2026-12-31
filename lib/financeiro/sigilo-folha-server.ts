/**
 * Sigilo da folha no servidor (as regras em sigilo-folha.ts): quais contas são de folha na empresa e a recusa das rotas
 * que abrem ou mudam uma conta de folha. Sempre só da empresa de quem chama.
 */
import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { idsCategoriasFolha, MSG_FOLHA, podeVerFolha, whereFolha, whereSemFolha } from "@/lib/financeiro/sigilo-folha";
import type { Permissoes } from "@/lib/permissoes";

type Db = Prisma.TransactionClient | typeof prisma;
/** Quem pede: o usuário da sessão */
export interface QuemPede { empresaId: string; permissoes?: Permissoes | unknown; role?: string | null }

export const semFolhaPara = (u: { permissoes?: Permissoes | unknown; role?: string | null }) =>
  !podeVerFolha({ permissoes: u.permissoes as Permissoes | null | undefined, role: u.role });

export async function categoriasDeFolha(empresaId: string, db: Db = prisma): Promise<string[]> {
  return idsCategoriasFolha(await db.categoriaFinanceira.findMany({
    where: { empresaId }, select: { id: true, nome: true, tipo: true, grupo: true, grupoId: true, codigo: true },
  }));
}

/** Os dois where da empresa: só a folha e tudo menos a folha */
export async function condicoesDaFolha(empresaId: string, db: Db = prisma) {
  const categorias = await categoriasDeFolha(empresaId, db);
  return { folha: whereFolha(categorias), semFolha: whereSemFolha(categorias) };
}

/** Os ids das contas de folha da empresa (entre `ids`, quando vierem) */
export async function contasDeFolha(empresaId: string, ids?: readonly string[], db: Db = prisma): Promise<Set<string>> {
  if (ids && !ids.length) return new Set();
  const { folha } = await condicoesDaFolha(empresaId, db);
  const contas = await db.contaPagar.findMany({ where: { empresaId, AND: [folha, ids ? { id: { in: [...new Set(ids)] } } : {}] }, select: { id: true } });
  return new Set(contas.map((c) => c.id));
}

/** As contas de folha para esconder de quem pede: nenhuma quando a pessoa tem a permissão Folha */
export const folhaOculta = async (empresaId: string, semFolha: boolean | undefined, db: Db = prisma): Promise<Set<string>> =>
  semFolha ? contasDeFolha(empresaId, undefined, db) : new Set();

const recusa = () => NextResponse.json({ erro: MSG_FOLHA }, { status: 403 });

/** 403 quando uma das contas a pagar é de folha e a pessoa não tem a permissão Folha; null = segue */
export async function recusaFolha(u: QuemPede, contaIds: string | readonly string[]): Promise<NextResponse | null> {
  if (!semFolhaPara(u)) return null;
  return (await contasDeFolha(u.empresaId, typeof contaIds === "string" ? [contaIds] : contaIds)).size ? recusa() : null;
}

/** A mesma recusa quando a ação alcança o lançamento parcelado inteiro: uma parcela de folha basta */
export async function recusaFolhaDoLancamento(u: QuemPede, contaId: string): Promise<NextResponse | null> {
  if (!semFolhaPara(u)) return null;
  const c = await prisma.contaPagar.findFirst({ where: { id: contaId, empresaId: u.empresaId }, select: { lancamentoId: true } });
  if (!c?.lancamentoId) return recusaFolha(u, contaId);
  const todas = await prisma.contaPagar.findMany({ where: { empresaId: u.empresaId, lancamentoId: c.lancamentoId }, select: { id: true } });
  return recusaFolha(u, [contaId, ...todas.map((x) => x.id)]);
}

/** A mesma recusa a partir dos pagamentos */
export async function recusaFolhaDoPagamento(u: QuemPede, pagamentoIds: readonly string[]): Promise<NextResponse | null> {
  if (!pagamentoIds.length || !semFolhaPara(u)) return null;
  const pagos = await prisma.pagamentoContaPagar.findMany({
    where: { id: { in: [...pagamentoIds] }, contaPagar: { empresaId: u.empresaId } }, select: { contaPagarId: true },
  });
  return recusaFolha(u, pagos.map((p) => p.contaPagarId));
}

/** A mesma recusa pela linha do banco conciliada (Desfazer conciliação) */
export async function recusaFolhaDoExtrato(u: QuemPede, extratoItemId: string): Promise<NextResponse | null> {
  if (!semFolhaPara(u)) return null;
  const ligadas = await prisma.conciliacao.findMany({
    where: { empresaId: u.empresaId, extratoItemId, desfeitaEm: null, pagamentoId: { not: null } }, select: { pagamentoId: true },
  });
  return recusaFolhaDoPagamento(u, ligadas.flatMap((l) => (l.pagamentoId ? [l.pagamentoId] : [])));
}

/** A mesma recusa pelas chaves da conciliação ("p:" pagamento, "cp:" conta em aberto) */
export async function recusaFolhaDasChaves(u: QuemPede, chaves: readonly string[]): Promise<NextResponse | null> {
  if (!semFolhaPara(u)) return null;
  const de = (prefixo: string) => chaves.filter((c) => c.startsWith(prefixo)).map((c) => c.slice(prefixo.length));
  return (await recusaFolha(u, de("cp:"))) ?? recusaFolhaDoPagamento(u, de("p:"));
}

/* ───────── As regras de repetição ───────── */

/** As repetições de folha da empresa: pelo colaborador ou pela categoria (a da regra ou a de uma linha do rateio) */
export async function ehRepeticaoDeFolha(empresaId: string) {
  const categorias = new Set(await categoriasDeFolha(empresaId));
  return (r: { tecnicoId: string | null; categoriaId: string | null; rateio?: unknown }) =>
    !!r.tecnicoId || (!!r.categoriaId && categorias.has(r.categoriaId))
    || (Array.isArray(r.rateio) && r.rateio.some((l) => categorias.has((l as { categoriaId?: string })?.categoriaId ?? "")));
}

/** 403 quando uma das ocorrências da repetição da conta (ou da despesa ligada à linha do banco) é de folha: o alcance não as mostra nem exclui */
export async function recusaFolhaDaRepeticao(u: QuemPede, de: { contaId: string } | { extratoItemId: string }): Promise<NextResponse | null> {
  if (!semFolhaPara(u)) return null;
  const alvo = "contaId" in de ? { id: de.contaId } : { pagamentos: { some: { conciliacoes: { some: { extratoItemId: de.extratoItemId, desfeitaEm: null } } } } };
  const contas = await prisma.contaPagar.findMany({ where: { empresaId: u.empresaId, recorrencia: { contas: { some: alvo } } }, select: { id: true } });
  return recusaFolha(u, contas.map((c) => c.id));
}

export async function recusaRepeticaoDeFolha(u: QuemPede, id: string): Promise<NextResponse | null> {
  if (!semFolhaPara(u)) return null;
  const regra = await prisma.contaPagarRecorrencia.findFirst({ where: { id, empresaId: u.empresaId }, select: { tecnicoId: true, categoriaId: true, rateio: true } });
  return regra && (await ehRepeticaoDeFolha(u.empresaId))(regra) ? recusa() : null;
}

/** 403 quando o lançamento (novo ou editado) vira folha: um colaborador como favorecido ou uma categoria de folha */
export async function recusaVirarFolha(
  u: QuemPede, d: { tecnicoId?: string | null; categoriaId?: string | null; rateio?: readonly { categoriaId?: string | null }[] | null },
): Promise<NextResponse | null> {
  if (!semFolhaPara(u)) return null;
  if (d.tecnicoId) return recusa();
  const pedidas = [d.categoriaId, ...(d.rateio ?? []).map((l) => l.categoriaId)].filter((c): c is string => !!c);
  if (!pedidas.length) return null;
  const categorias = new Set(await categoriasDeFolha(u.empresaId));
  return pedidas.some((c) => categorias.has(c)) ? recusa() : null;
}
