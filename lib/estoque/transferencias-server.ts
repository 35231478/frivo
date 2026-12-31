/**
 * As transferências (entre locais, e entre um local e um veículo) junto das movimentações do razão, no histórico do
 * produto e no relatório Movimentações de estoque. Elas moram em tabelas próprias porque não mudam o saldo da empresa:
 * só o de cada local. Aqui viram uma linha com o saldo do momento, na ordem da data.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ignorarAcento } from "@/lib/busca-sem-acento";
import { nomesDosLocais } from "@/lib/estoque/locais-server";
import { arred } from "@/lib/estoque/regras";
import { paresDeVeiculos } from "@/lib/estoque/transferencia-par";

export interface Transferencia {
  id: string; produtoId: string; data: Date; criadoEm: Date;
  /** Sempre positiva: sai de um local e entra no outro */
  quantidade: number;
  /** "Almoxarifado → Filial" */
  locais: string;
  observacao: string | null; criadoPorId: string | null;
}

/** As transferências pedidas, da mais nova para a mais antiga. `busca`: na observação */
export async function transferenciasDoEstoque(empresaId: string, o: { produtoId?: string; gte?: Date; lt?: Date; busca?: string }): Promise<Transferencia[]> {
  const data = o.gte || o.lt ? { ...(o.gte && { gte: o.gte }), ...(o.lt && { lt: o.lt }) } : undefined;
  const comum = { empresaId, ...(o.produtoId && { produtoId: o.produtoId }), ...(o.busca && { observacao: { contains: o.busca, mode: "insensitive" as const } }) };
  const [entreLocais, comVeiculo] = await Promise.all([
    prisma.estoqueTransferenciaLocal.findMany({
      where: await ignorarAcento<Prisma.EstoqueTransferenciaLocalWhereInput>("EstoqueTransferenciaLocal", empresaId, { ...comum, ...(data && { data }) }),
      select: { id: true, produtoId: true, data: true, criadoEm: true, quantidade: true, deLocalId: true, paraLocalId: true, observacao: true, criadoPorId: true },
    }),
    prisma.estoqueTransferencia.findMany({
      where: await ignorarAcento<Prisma.EstoqueTransferenciaWhereInput>("EstoqueTransferencia", empresaId, { ...comum, ...(data && { criadoEm: data }) }),
      select: { id: true, produtoId: true, criadoEm: true, quantidade: true, localId: true, veiculoId: true, origem: true, observacao: true, criadoPorId: true },
    }),
  ]);
  if (!entreLocais.length && !comVeiculo.length) return [];
  const nomes = await nomesDosLocais(empresaId);
  const pares = paresDeVeiculos(comVeiculo);
  const trajeto = (de: string | null, para: string | null) => `${nomes.de(de)} → ${nomes.de(para)}`;
  return [
    ...entreLocais.map(({ deLocalId, paraLocalId, ...t }) => ({ ...t, quantidade: arred(Number(t.quantidade)), locais: trajeto(deLocalId, paraLocalId) })),
    // Positiva = do local para o veículo; negativa = a volta
    ...comVeiculo.flatMap(({ localId, veiculoId, origem: _, ...t }) => {
      const q = Number(t.quantidade), par = pares.get(t.id);
      // De um veículo para outro: uma linha só, a da entrada
      if (par) return q > 0 ? [{ ...t, data: t.criadoEm, quantidade: arred(q), locais: trajeto(par.veiculoId, veiculoId) }] : [];
      return { ...t, data: t.criadoEm, quantidade: arred(Math.abs(q)), locais: q > 0 ? trajeto(localId, veiculoId) : trajeto(veiculoId, localId) };
    }),
  ].sort((a, b) => b.data.getTime() - a.data.getTime() || b.criadoEm.getTime() - a.criadoEm.getTime() || (a.id < b.id ? 1 : -1));
}

type NaOrdem = { data: Date; criadoEm: Date };
const antes = (a: NaOrdem, b: NaOrdem) => a.data > b.data || (+a.data === +b.data && a.criadoEm > b.criadoEm);

/**
 * Uma página das movimentações com as transferências no lugar da data (as duas listas da mais nova para a mais antiga).
 * Lê do razão só o que cabe: a página pode começar no máximo `transferencias.length` movimentações antes do seu início.
 */
export async function paginaComTransferencias<M extends NaOrdem>(o: {
  totalMovs: number; transferencias: readonly Transferencia[]; skip: number; take: number; lerMovs: (skip: number, take: number) => Promise<M[]>;
}): Promise<(M | Transferencia)[]> {
  const n = o.transferencias.length;
  const desde = Math.min(Math.max(0, o.skip - n), Math.max(0, o.totalMovs - 1));
  const movs = o.totalMovs ? await o.lerMovs(desde, o.take + n) : [];
  // As transferências anteriores ao pedaço lido são de páginas anteriores
  const puladas = desde > 0 && movs.length ? o.transferencias.filter((t) => antes(t, movs[0])).length : 0;
  const juntas: (M | Transferencia)[] = [];
  let i = 0, k = puladas;
  while (i < movs.length || k < n) juntas.push(k < n && (i >= movs.length || antes(o.transferencias[k], movs[i])) ? o.transferencias[k++] : movs[i++]);
  const inicio = o.skip - desde - puladas;
  return juntas.slice(inicio, inicio + o.take);
}

export const ehTransferencia = <M extends object>(l: M | Transferencia): l is Transferencia => "locais" in l;

/** O saldo do produto no momento de cada transferência (ela não o muda), e quem a fez */
export async function dadosDasTransferencias(empresaId: string, ts: readonly Transferencia[]): Promise<{ saldo: Map<string, number>; pessoa: Map<string, string> }> {
  if (!ts.length) return { saldo: new Map(), pessoa: new Map() };
  const ids = ts.map((t) => t.id);
  const autores = [...new Set(ts.flatMap((t) => (t.criadoPorId ? [t.criadoPorId] : [])))];
  const saldoEm = (data: Prisma.Sql) => Prisma.sql`COALESCE((SELECT m.saldo_apos FROM movimentacoes_estoque m
    WHERE m.empresa_id = ${empresaId} AND m.produto_id = t.produto_id AND (m.data < ${data} OR (m.data = ${data} AND m.criado_em <= t.criado_em))
    ORDER BY m.data DESC, m.criado_em DESC, m.id DESC LIMIT 1), 0)::float8`;
  const [saldos, pessoas] = await Promise.all([
    prisma.$queryRaw<{ id: string; saldo: number }[]>`
      SELECT t.id, ${saldoEm(Prisma.sql`t.data`)} AS saldo FROM estoque_transferencias_locais t WHERE t.empresa_id = ${empresaId} AND t.id = ANY(${ids}::text[])
      UNION ALL
      SELECT t.id, ${saldoEm(Prisma.sql`t.criado_em`)} AS saldo FROM estoque_transferencias t WHERE t.empresa_id = ${empresaId} AND t.id = ANY(${ids}::text[])`,
    autores.length ? prisma.usuario.findMany({ where: { empresaId, id: { in: autores } }, select: { id: true, nome: true } }) : [],
  ]);
  return { saldo: new Map(saldos.map((s) => [s.id, arred(s.saldo)])), pessoa: new Map(pessoas.map((p) => [p.id, p.nome])) };
}
