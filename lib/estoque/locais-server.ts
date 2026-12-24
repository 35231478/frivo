import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { arred } from "@/lib/estoque/regras";
import { controlaEstoqueVeiculo } from "@/lib/estoque/veiculo";
import { movimentosDosVeiculos, noVeiculoEm } from "@/lib/estoque/contagem-almoxarifado";
import { movimentosDosLocais } from "@/lib/estoque/locais-movimentos";
import { NOME_LOCAL_PRINCIPAL, type LocalDaEmpresa, type SaldoNoLocal } from "@/lib/estoque/locais";

/** Locais de estoque no banco: quem são e quanto cada um tem (regra em lib/estoque/locais). Sempre da empresa da sessão. */
type Db = Prisma.TransactionClient | typeof prisma;

/** O Almoxarifado (principal e padrão) nasce na primeira leitura; dois pedidos juntos não criam dois (índice único) */
export async function garantirLocalPrincipal(empresaId: string, db: Db = prisma): Promise<void> {
  if (await db.localEstoque.findFirst({ where: { empresaId, principal: true }, select: { id: true } })) return;
  const temPadrao = await db.localEstoque.findFirst({ where: { empresaId, padrao: true }, select: { id: true } });
  await db.localEstoque.createMany({ data: [{ empresaId, nome: NOME_LOCAL_PRINCIPAL, principal: true, padrao: !temPadrao }], skipDuplicates: true });
}

/** Os locais da empresa, o padrão primeiro, e ao lado deles os veículos (com "Controlar estoque do veículo" ligado) */
export async function locaisDaEmpresa(empresaId: string, db: Db = prisma, o: { inativos?: boolean } = {}): Promise<LocalDaEmpresa[]> {
  await garantirLocalPrincipal(empresaId, db);
  const [locais, comVeiculos] = await Promise.all([
    db.localEstoque.findMany({ where: { empresaId, ...(!o.inativos && { ativo: true }) }, orderBy: [{ padrao: "desc" }, { nome: "asc" }], select: { id: true, nome: true, padrao: true, principal: true, ativo: true } }),
    controlaEstoqueVeiculo(empresaId, db),
  ]);
  const veiculos = comVeiculos
    ? await db.veiculo.findMany({ where: { empresaId, ...(!o.inativos && { status: { not: "INATIVO" } }) }, orderBy: { placa: "asc" }, select: { id: true, placa: true, modelo: true, status: true } })
    : [];
  return [
    ...locais.map((l) => ({ ...l, tipo: "LOCAL" as const })),
    ...veiculos.map((v) => ({ id: v.id, nome: `${v.placa} · ${v.modelo}`, tipo: "VEICULO" as const, padrao: false, principal: false, ativo: v.status !== "INATIVO" })),
  ];
}

/** O nome de cada local ou veículo, para as listas (o excluído também tem de aparecer) */
export async function nomesDosLocais(empresaId: string, db: Db = prisma): Promise<{ de: (localId: string | null | undefined) => string; principalId: string }> {
  await garantirLocalPrincipal(empresaId, db);
  const [locais, veiculos] = await Promise.all([
    db.localEstoque.findMany({ where: { empresaId }, select: { id: true, nome: true, principal: true } }),
    db.veiculo.findMany({ where: { empresaId }, select: { id: true, placa: true, modelo: true } }),
  ]);
  const nomes = new Map([...locais.map((l) => [l.id, l.nome] as const), ...veiculos.map((v) => [v.id, `${v.placa} · ${v.modelo}`] as const)]);
  const principal = locais.find((l) => l.principal);
  return { de: (id) => (id ? nomes.get(id) ?? "Local excluído" : principal?.nome ?? NOME_LOCAL_PRINCIPAL), principalId: principal?.id ?? "" };
}

/**
 * O saldo de cada produto em cada local (produto → locais), agora. O principal é o que sobra do saldo da empresa; o
 * veículo sem contagem aparece com `null` quando já teve movimento (o que se sabe dele já saiu da conta do principal).
 */
export async function saldosPorLocal(empresaId: string, produtoIds: readonly string[] | null, db: Db = prisma, agora: Date = new Date()): Promise<Map<string, SaldoNoLocal[]>> {
  const saida = new Map<string, SaldoNoLocal[]>();
  if (produtoIds && !produtoIds.length) return saida;
  await garantirLocalPrincipal(empresaId, db);
  const [locais, produtos, movimentos, comVeiculos] = await Promise.all([
    db.localEstoque.findMany({ where: { empresaId }, select: { id: true, principal: true } }),
    db.produto.findMany({ where: { empresaId, ...(produtoIds ? { id: { in: [...new Set(produtoIds)] } } : { controlaEstoque: true }) }, select: { id: true, saldo: true } }),
    movimentosDosLocais(db, empresaId, produtoIds),
    controlaEstoqueVeiculo(empresaId, db),
  ]);
  const veiculos = comVeiculos ? (await movimentosDosVeiculos(db, empresaId, produtoIds)).porProduto : new Map<string, Map<string, Parameters<typeof noVeiculoEm>[0]>>();
  const principal = locais.find((l) => l.principal)!;
  const outros = new Map<string, Map<string, number>>();
  for (const m of movimentos) {
    let p = outros.get(m.produtoId);
    if (!p) outros.set(m.produtoId, (p = new Map()));
    p.set(m.localId, (p.get(m.localId) ?? 0) + m.quantidade);
  }
  for (const p of produtos) {
    const linhas: SaldoNoLocal[] = [];
    let fora = 0;
    for (const l of locais) {
      if (l.principal) continue;
      const q = arred(outros.get(p.id)?.get(l.id) ?? 0);
      fora += q;
      linhas.push({ localId: l.id, quantidade: q });
    }
    for (const [veiculoId, mov] of veiculos.get(p.id) ?? []) {
      const v = noVeiculoEm(mov, agora.getTime());
      fora += v.quantidade;
      linhas.push(v.semContagem ? { localId: veiculoId, quantidade: null, registrado: v.quantidade } : { localId: veiculoId, quantidade: v.quantidade });
    }
    saida.set(p.id, [{ localId: principal.id, quantidade: arred(Number(p.saldo) - fora) }, ...linhas]);
  }
  return saida;
}

/** O saldo de um produto num local; null = veículo sem contagem (saldo não conhecido) */
export async function saldoNoLocal(empresaId: string, produtoId: string, localId: string, db: Db = prisma): Promise<number | null> {
  const l = (await saldosPorLocal(empresaId, [produtoId], db)).get(produtoId)?.find((x) => x.localId === localId);
  return l ? l.quantidade : 0;
}
