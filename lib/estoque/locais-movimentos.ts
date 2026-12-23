import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * O que mexeu em cada local, lido do razão e das transferências (sem import dos veículos, para servir aos dois lados:
 * lib/estoque/contagem-almoxarifado e lib/estoque/locais-server).
 */
type Db = Prisma.TransactionClient | typeof prisma;

export interface MovimentoNoLocal { produtoId: string; localId: string; quantidade: number; data: Date }

const filtro = (ids: readonly string[] | null) => (ids ? { produtoId: { in: [...new Set(ids)] } } : {});

/** Os locais da empresa que não são o principal (os que têm conta própria) */
async function outrosLocais(db: Db, empresaId: string): Promise<Set<string>> {
  return new Set((await db.localEstoque.findMany({ where: { empresaId, principal: false }, select: { id: true } })).map((l) => l.id));
}

/** As entradas e saídas manuais feitas num veículo (o local_id de um movimento manual que não é um local da empresa) */
export async function manuaisComLocal(db: Db, empresaId: string, produtoIds: readonly string[] | null): Promise<{ veiculos: MovimentoNoLocal[] }> {
  const movs = await db.movimentacaoEstoque.findMany({
    where: { empresaId, ...filtro(produtoIds), localId: { not: null }, refId: null, origem: { in: ["ENTRADA_MANUAL", "AJUSTE"] } },
    select: { produtoId: true, localId: true, quantidade: true, data: true },
  });
  if (!movs.length) return { veiculos: [] };
  const locais = await outrosLocais(db, empresaId);
  return { veiculos: movs.filter((m) => !locais.has(m.localId!)).map((m) => ({ produtoId: m.produtoId, localId: m.localId!, quantidade: Number(m.quantidade), data: m.data })) };
}

/** Tudo o que entrou e saiu dos locais que não são o principal, com sinal. Empresa com um local só: nada a somar */
export async function movimentosDosLocais(db: Db, empresaId: string, produtoIds: readonly string[] | null): Promise<MovimentoNoLocal[]> {
  const locais = await outrosLocais(db, empresaId);
  if (!locais.size) return [];
  const ids = [...locais];
  const [razao, transferencias, doVeiculo] = await Promise.all([
    db.movimentacaoEstoque.findMany({ where: { empresaId, ...filtro(produtoIds), localId: { in: ids } }, select: { produtoId: true, localId: true, quantidade: true, data: true } }),
    db.estoqueTransferenciaLocal.findMany({
      where: { empresaId, ...filtro(produtoIds), OR: [{ deLocalId: { in: ids } }, { paraLocalId: { in: ids } }] },
      select: { produtoId: true, deLocalId: true, paraLocalId: true, quantidade: true, data: true },
    }),
    db.estoqueTransferencia.findMany({ where: { empresaId, ...filtro(produtoIds), localId: { in: ids } }, select: { produtoId: true, localId: true, quantidade: true, criadoEm: true } }),
  ]);
  const saida: MovimentoNoLocal[] = razao.map((m) => ({ produtoId: m.produtoId, localId: m.localId!, quantidade: Number(m.quantidade), data: m.data }));
  for (const t of transferencias) {
    const q = Number(t.quantidade);
    if (locais.has(t.deLocalId)) saida.push({ produtoId: t.produtoId, localId: t.deLocalId, quantidade: -q, data: t.data });
    if (locais.has(t.paraLocalId)) saida.push({ produtoId: t.produtoId, localId: t.paraLocalId, quantidade: q, data: t.data });
  }
  // Positiva = saiu do local para o veículo; negativa = voltou do veículo para o local
  for (const t of doVeiculo) saida.push({ produtoId: t.produtoId, localId: t.localId!, quantidade: -Number(t.quantidade), data: t.criadoEm });
  return saida;
}
