/**
 * Kit de produtos na lista de Produtos. O kit continua em KitMaterial (é dele que o serviço lê os materiais padrão) e tem
 * UM produto que o representa: código, valor de venda, categoria, NCM e situação. Vendido, o que sai do estoque são os
 * itens (o produto do kit nunca controla estoque).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { criarProdutoComCodigo } from "@/lib/cadastros/codigos-server";
import { quantidadeDoItemNoKit } from "@/lib/orcamentos/metros-linha";
import { arred } from "@/lib/estoque/regras";

type Db = Prisma.TransactionClient | typeof prisma;

/** O que o produto do kit sempre tem: não controla estoque e é vendido em linha própria */
export const FIXOS_DO_KIT = { controlaEstoque: false, uso: "PECA" as const };

/** Os kits criados antes desta versão ganham o produto deles. Sem kit pendente, é só uma contagem. */
export async function garantirProdutosDosKits(empresaId: string): Promise<void> {
  if (!(await prisma.kitMaterial.count({ where: { empresaId, produtoId: null } }))) return;
  await prisma.$transaction(async (tx) => {
    // Duas listas abertas ao mesmo tempo: a segunda espera e já não acha nada pendente
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`kit-produto:${empresaId}`}))`;
    const kits = await tx.kitMaterial.findMany({ where: { empresaId, produtoId: null }, orderBy: { criadoEm: "asc" }, select: { id: true } });
    for (const k of kits) await sincronizarProdutoDoKit(empresaId, k.id, tx);
  }, { timeout: 60_000 });
}

/** Leva nome, descrição e situação do kit para o produto dele (criando o produto, se faltar). */
export async function sincronizarProdutoDoKit(empresaId: string, kitId: string, tx: Prisma.TransactionClient): Promise<string | null> {
  const k = await tx.kitMaterial.findFirst({ where: { id: kitId, empresaId }, select: { id: true, nome: true, descricao: true, ativo: true, produtoId: true } });
  if (!k) return null;
  const dados = { nome: k.nome, descricao: k.descricao, ativo: k.ativo };
  if (k.produtoId) { await tx.produto.update({ where: { id: k.produtoId }, data: dados }); return k.produtoId; }
  const p = await criarProdutoComCodigo(empresaId, (codigo, t) => t.produto.create({ data: { ...dados, ...FIXOS_DO_KIT, codigo, empresaId }, select: { id: true } }), tx);
  await tx.kitMaterial.update({ where: { id: k.id }, data: { produtoId: p.id } });
  return p.id;
}

export interface ComponenteDoKit { produtoId: string; quantidade: number; nome: string; unidade: string; controlaEstoque: boolean }
export interface KitVendido { nome: string; itens: ComponenteDoKit[] }

/** Dos produtos pedidos, os que são kit, com os itens de UM kit (na unidade do estoque; o mesmo produto somado) */
export async function kitsDosProdutos(empresaId: string, produtoIds: readonly string[], db: Db = prisma): Promise<Map<string, KitVendido>> {
  const saida = new Map<string, KitVendido>();
  if (!produtoIds.length) return saida;
  const kits = await db.kitMaterial.findMany({
    where: { empresaId, produtoId: { in: [...new Set(produtoIds)] } },
    select: {
      nome: true, produtoId: true, comprimentoPadrao: true,
      itens: { orderBy: { ordem: "asc" }, select: { produtoId: true, quantidade: true, escalaComprimento: true, arredondaCima: true, produto: { select: { nome: true, unidade: true, controlaEstoque: true } } } },
    },
  });
  for (const k of kits) {
    const itens = new Map<string, ComponenteDoKit>();
    for (const i of k.itens) {
      const { quantidade } = quantidadeDoItemNoKit(i, k);
      const ja = itens.get(i.produtoId);
      itens.set(i.produtoId, { produtoId: i.produtoId, quantidade: arred((ja?.quantidade ?? 0) + quantidade), nome: i.produto.nome, unidade: i.produto.unidade || "un", controlaEstoque: i.produto.controlaEstoque });
    }
    saida.set(k.produtoId!, { nome: k.nome, itens: [...itens.values()] });
  }
  return saida;
}

/** Troca, num mapa produto → quantidade, cada kit pelos itens dele */
export async function abrirKits(empresaId: string, quantidades: Map<string, number>, db: Db = prisma): Promise<Map<string, number>> {
  const kits = await kitsDosProdutos(empresaId, [...quantidades.keys()], db);
  if (!kits.size) return quantidades;
  const saida = new Map<string, number>();
  const somar = (id: string, q: number) => saida.set(id, arred((saida.get(id) ?? 0) + q));
  for (const [id, q] of quantidades) {
    const kit = kits.get(id);
    if (!kit) somar(id, q); else for (const i of kit.itens) somar(i.produtoId, i.quantidade * q);
  }
  return saida;
}
