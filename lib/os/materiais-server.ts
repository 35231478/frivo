import { precosDosItens } from "@/lib/precos/tabela-vigente-server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ErroRefEmpresa, validarRefEmpresa, validarRefsEmpresa } from "@/lib/ref-empresa";
import { erroDosMateriais, materialAvulso, regraDeCobranca, type CobrancaMateriais, type MaterialOrcamento } from "@/lib/orcamentos/materiais";
import { materiaisPadraoDoServico, metrosPadraoDoServico, precosDeVendaParaCliente, produtoComoMaterial } from "@/lib/orcamentos/materiais-server";
import { camposMetrosDoMaterial } from "@/lib/orcamentos/metros-linha";
import { prepararItemOs, type EntradaItemOs, type ItemOsPreparado } from "@/lib/os/materiais";
import { custoDoMaterialOs } from "@/lib/os/custo";
import { custosMedios } from "@/lib/estoque/custo";
import { arred } from "@/lib/estoque/regras";
import { comportamentoDoProduto } from "@/lib/estoque/categoria";
import { regraDoContrato } from "@/lib/contratos/materiais-campo";
import { temModulo } from "@/lib/modulos/servidor";
import { kitsDosProdutos, type KitVendido } from "@/lib/produtos/kit-server";

/**
 * Estoque E3.3b — lado do servidor dos itens da OS com materiais/peças. A regra é a pura (lib/os/materiais +
 * lib/orcamentos/materiais); aqui entra o banco: preço do catálogo para o cliente da OS, materializar a composição
 * (reusa o do orçamento), conferir que o catálogo é da empresa e gravar o item + snapshot + peças derivadas.
 */

type Tx = Prisma.TransactionClient;

/**
 * Preço de um serviço do catálogo para o cliente: o da tabela de preços que vale para ele (a linha do serviço ou a regra
 * automática; a do contrato da OS quando houver, lib/precos/tabela-vigente-server) ou o padrão.
 */
export async function precoDoServicoParaCliente(empresaId: string, clienteId: string | null | undefined, servicoId: string, contratoId?: string | null) {
  const s = await prisma.servico.findFirst({ where: { id: servicoId, empresaId }, select: { id: true, nome: true, descricao: true, unidade: true, valorPadrao: true, _count: { select: { materiais: true } } } });
  if (!s) return null;
  let valor = s.valorPadrao == null ? 0 : Number(s.valorPadrao);
  let origemPreco: "padrao" | "contrato" = "padrao";
  if (clienteId) {
    const it = (await precosDosItens(empresaId, { clienteId, contratoId }, [{ tipo: "SERVICO", id: servicoId }])).get(servicoId);
    if (it) { valor = it.valorFinal; origemPreco = "contrato"; }
  }
  return { servico: s, valorUnitario: valor, origemPreco, temMateriais: s._count.materiais > 0 };
}

/**
 * O que a tela precisa para adicionar um item do catálogo na OS: descrição, unidade, preço (tabela do cliente ou
 * padrão) e, no serviço com composição, os materiais já materializados (kit explodido, venda e custo).
 */
export async function catalogoParaItemOs(empresaId: string, clienteId: string | null, p: { servicoId?: string | null; produtoId?: string | null }, contratoId?: string | null) {
  if (p.servicoId) {
    const r = await precoDoServicoParaCliente(empresaId, clienteId, p.servicoId, contratoId);
    if (!r) return null;
    const materiais = r.temMateriais ? await materiaisPadraoDoServico(empresaId, p.servicoId, clienteId) : [];
    // Parte 3: os metros de linha do kit (padrão = o comprimento do kit)
    const metros = r.temMateriais ? await metrosPadraoDoServico(empresaId, p.servicoId) : null;
    return { tipo: "SERVICO" as const, servicoId: r.servico.id, descricao: r.servico.nome, unidade: r.servico.unidade, valorUnitario: r.valorUnitario, origemPreco: r.origemPreco, materiais: materiais ?? [], ...(metros && { metrosLinha: metros.metrosPadrao, ...metros }) };
  }
  if (p.produtoId) {
    const r = await produtoComoMaterial(empresaId, p.produtoId, clienteId);
    if (!r) return null;
    const m = materialAvulso({ produtoId: r.produto.id, nome: r.produto.nome, unidade: r.produto.unidade, comportamento: comportamentoDoProduto(r.produto), valorVendaUnit: r.valorVendaUnit, custoUnit: r.custoUnit });
    const [precos, tabela] = await Promise.all([precosDeVendaParaCliente(empresaId, clienteId, [r.produto.id], contratoId), precosDosItens(empresaId, { clienteId, contratoId }, [{ tipo: "PRODUTO", id: r.produto.id }])]);
    // Preço da tabela do cliente = "contrato" (travado na tela, como no serviço — lib/precos/trava-tabela)
    const origemPreco = tabela.has(r.produto.id) ? "contrato" as const : "padrao" as const;
    return { tipo: "PRODUTO" as const, produtoId: r.produto.id, descricao: r.produto.nome, unidade: r.produto.unidade, valorUnitario: precos.get(r.produto.id) ?? 0, origemPreco, material: m };
  }
  return null;
}

/**
 * "Orçamento E2" — a regra de cobrança dos materiais da OS: a gravada nela (copiada do orçamento ao gerar, ou fixada
 * antes); sem regra ainda, a da EMPRESA hoje — e, se o item tem materiais (`fixar`), ela fica gravada na OS daqui em
 * diante (mudar a configuração depois não altera esta OS).
 */
export async function regraDaOs(osId: string, empresaId: string, fixar: boolean): Promise<CobrancaMateriais> {
  const os = await prisma.ordemServico.findFirst({ where: { id: osId, empresaId }, select: { cobrancaMateriais: true, contrato: { select: { materiaisCampo: true } } } });
  if (os?.cobrancaMateriais) return os.cobrancaMateriais;
  // PJ4.2 (item 17): a OS de contrato que escolheu como cobrar o material segue o contrato; sem a opção, a empresa
  const doContrato = regraDoContrato(os?.contrato?.materiaisCampo);
  const cfg = doContrato ? null : await prisma.configuracao.findUnique({ where: { empresaId }, select: { orcamentoCobrancaMateriais: true } });
  const regra = doContrato ?? regraDeCobranca(cfg?.orcamentoCobrancaMateriais);
  if (fixar && os) await prisma.ordemServico.updateMany({ where: { id: osId, empresaId, cobrancaMateriais: null }, data: { cobrancaMateriais: regra } });
  return regra;
}

/** Confere (400 via ErroRefEmpresa) e monta o item: catálogo e produtos dos materiais da empresa da sessão. */
export async function prepararItemOsConferido(empresaId: string, e: EntradaItemOs, regra?: CobrancaMateriais | null): Promise<ItemOsPreparado> {
  const erro = erroDosMateriais(e.materiais ?? []);
  if (erro) throw new ErroRefEmpresa(erro);
  await Promise.all([
    validarRefEmpresa("servico", e.tipo === "PRODUTO" ? null : e.servicoId, empresaId, "Serviço do catálogo"),
    validarRefEmpresa("produto", e.tipo === "PRODUTO" ? e.produtoId : null, empresaId, "Produto do catálogo"),
    validarRefsEmpresa("produto", (e.materiais ?? []).map((m) => m.produtoId), empresaId, "Produto do material"),
  ]);
  return prepararItemOs(e, regra);
}

const linha = (p: ItemOsPreparado) => ({
  tipo: p.tipo, servicoId: p.servicoId, produtoId: p.produtoId, descricao: p.descricao, quantidade: p.quantidade, valorUnitario: p.valorUnitario, valorTotal: p.valorTotal,
  valorBase: p.valorBase, ajusteMateriais: p.ajusteMateriais, valorManual: p.valorManual,
  metrosLinha: p.metrosLinha, metrosPadrao: p.metrosPadrao, valorMetroAdicional: p.valorMetroAdicional,
});
const materialData = (m: MaterialOrcamento & { ordem: number }) => ({
  produtoId: m.produtoId ?? null, descricao: m.descricao, unidade: m.unidade || "un", comportamento: m.comportamento, quantidade: m.quantidade, quantidadePadrao: m.quantidadePadrao,
  valorVendaUnit: m.valorVendaUnit, custoUnit: m.custoUnit ?? null, origem: m.origem, kitNome: m.kitNome ?? null, ordem: m.ordem,
  ...camposMetrosDoMaterial(m),
});

/** Grava os filhos de um item de serviço já criado: o snapshot e, para cada peça, o item PRODUTO derivado. */
async function gravarFilhos(tx: Tx, osId: string, itemId: string, p: ItemOsPreparado, ordemBase: number, extra: Record<string, unknown> = {}) {
  const ids: string[] = [];
  for (const m of p.materiais) ids.push((await tx.osMaterial.create({ data: { ...materialData(m), ordemServicoId: osId, osItemId: itemId } })).id);
  for (const [i, pc] of p.pecas.entries()) {
    await tx.osItemOrcamento.create({ data: {
      ordemServicoId: osId, tipo: "PRODUTO", produtoId: pc.produtoId, descricao: pc.descricao, quantidade: pc.quantidade, valorUnitario: pc.valorUnitario, valorTotal: pc.valorTotal,
      materialId: ids[pc.idxMaterial] ?? null, ordem: ordemBase + 1 + i, ...extra,
    } });
  }
}

/**
 * QA-38: o produto avulso da OS (item PRODUTO do catálogo, que controla estoque e não vem de um serviço nem do campo)
 * tem o próprio material, com a mesma quantidade: é ele que entra na separação e baixa o estoque no consumo. O item é a
 * cobrança, o material é o físico; nada muda no valor. Sem o módulo Estoque, nada nasce.
 */
export async function materialDoProdutoAvulso(tx: Tx, itemId: string) {
  const i = await tx.osItemOrcamento.findUnique({
    where: { id: itemId },
    select: {
      tipo: true, produtoId: true, materialId: true, materialCampoId: true, descricao: true, quantidade: true, valorUnitario: true, ordemServicoId: true,
      ordemServico: { select: { empresaId: true } }, produto: { select: { nome: true, unidade: true, controlaEstoque: true } }, materiais: { select: { id: true }, take: 1 },
    },
  });
  if (!i || i.tipo !== "PRODUTO" || !i.produtoId || i.materialId || i.materialCampoId) return;
  // Kit de produtos: o físico são os itens dele, um material para cada
  const kit = (await kitsDosProdutos(i.ordemServico.empresaId, [i.produtoId], tx)).get(i.produtoId);
  if (kit) return materiaisDoKitAvulso(tx, itemId, { ordemServicoId: i.ordemServicoId, empresaId: i.ordemServico.empresaId, quantidade: Number(i.quantidade) }, kit);
  if (!i.produto?.controlaEstoque) return;
  if (i.materiais.length) { await tx.osMaterial.update({ where: { id: i.materiais[0].id }, data: { quantidade: i.quantidade, valorVendaUnit: i.valorUnitario } }); return; }
  const { empresaId } = i.ordemServico;
  if (!(Number(i.quantidade) > 0) || !(await temModulo(empresaId, "estoque"))) return;
  const custo = (await custosMedios(empresaId, [i.produtoId], tx)).get(i.produtoId) ?? null;
  await tx.osMaterial.create({ data: materialAvulsoDaOs({ osId: i.ordemServicoId, itemId, produtoId: i.produtoId, quantidade: i.quantidade, valorUnitario: i.valorUnitario }, i.produto, custo) });
}

const materialAvulsoDaOs = (
  i: { osId: string; itemId: string; produtoId: string; quantidade: number | Prisma.Decimal; valorUnitario: number | Prisma.Decimal },
  produto: { nome: string; unidade: string | null }, custoUnit: number | null,
) => ({
  ordemServicoId: i.osId, osItemId: i.itemId, produtoId: i.produtoId, descricao: produto.nome, unidade: produto.unidade || "un",
  comportamento: "VENDA_A_PARTE" as const, quantidade: i.quantidade, quantidadePadrao: i.quantidade, valorVendaUnit: i.valorUnitario, custoUnit, origem: "AVULSO" as const,
});

const materialDoKitDaOs = (i: { osId: string; itemId: string }, kit: KitVendido, c: KitVendido["itens"][number], quantidade: number, ordem: number, custoUnit: number | null) => ({
  ordemServicoId: i.osId, osItemId: i.itemId, produtoId: c.produtoId, descricao: c.nome, unidade: c.unidade, comportamento: "INCLUSO_NO_SERVICO" as const,
  quantidade, quantidadePadrao: quantidade, valorVendaUnit: 0, custoUnit, origem: "KIT" as const, kitNome: kit.nome, ordem,
});

/**
 * O mesmo que `materialDoProdutoAvulso`, para as linhas de produto que acabaram de nascer (a OS do orçamento): o
 * cadastro, os kits e os custos são lidos uma vez, e os materiais são gravados em lote.
 */
export async function materiaisDosProdutosAvulsos(tx: Tx, empresaId: string, osId: string, itens: { itemId: string; produtoId: string; quantidade: number; valorUnitario: number }[]) {
  const comQuantidade = itens.filter((i) => i.quantidade > 0);
  if (!comQuantidade.length || !(await temModulo(empresaId, "estoque"))) return;
  const ids = [...new Set(comQuantidade.map((i) => i.produtoId))];
  const produtos = new Map((await tx.produto.findMany({ where: { empresaId, id: { in: ids } }, select: { id: true, nome: true, unidade: true, controlaEstoque: true } })).map((p) => [p.id, p]));
  const kits = await kitsDosProdutos(empresaId, ids, tx);
  const custos = await custosMedios(empresaId, [...ids, ...[...kits.values()].flatMap((k) => k.itens.map((c) => c.produtoId))], tx);
  const custo = (id: string) => custos.get(id) ?? null;
  const linhas = comQuantidade.flatMap((i): Prisma.OsMaterialCreateManyInput[] => {
    const kit = kits.get(i.produtoId), produto = produtos.get(i.produtoId);
    // Kit de produtos: o físico são os itens dele, um material para cada
    if (kit) return kit.itens.filter((c) => c.controlaEstoque).flatMap((c, ordem) => {
      const quantidade = arred(c.quantidade * i.quantidade);
      return quantidade > 0 ? [materialDoKitDaOs({ osId, itemId: i.itemId }, kit, c, quantidade, ordem, custo(c.produtoId))] : [];
    });
    return produto?.controlaEstoque ? [materialAvulsoDaOs({ osId, ...i }, produto, custo(i.produtoId))] : [];
  });
  if (linhas.length) await tx.osMaterial.createMany({ data: linhas });
}

/**
 * O kit vendido na OS: um material por item que controla estoque, na quantidade do item × a do kit. O valor fica todo na
 * linha do kit (o material não cobra nada). Mudou a quantidade da linha: cada material acompanha; o que já existe nunca some.
 */
async function materiaisDoKitAvulso(tx: Tx, itemId: string, linha: { ordemServicoId: string; empresaId: string; quantidade: number }, kit: KitVendido) {
  if (!(linha.quantidade > 0)) return;
  const fisicos = kit.itens.filter((c) => c.controlaEstoque);
  const existentes = new Map((await tx.osMaterial.findMany({ where: { osItemId: itemId, produtoId: { not: null } }, select: { id: true, produtoId: true } })).map((m) => [m.produtoId!, m.id]));
  const novos = fisicos.filter((c) => !existentes.has(c.produtoId));
  const custos = novos.length ? await custosMedios(linha.empresaId, novos.map((c) => c.produtoId), tx) : new Map<string, number>();
  const comEstoque = await temModulo(linha.empresaId, "estoque");
  for (const [ordem, c] of fisicos.entries()) {
    const quantidade = arred(c.quantidade * linha.quantidade);
    const ja = existentes.get(c.produtoId);
    if (ja) { await tx.osMaterial.update({ where: { id: ja }, data: { quantidade } }); continue; }
    if (!comEstoque || !(quantidade > 0)) continue;
    await tx.osMaterial.create({ data: materialDoKitDaOs({ osId: linha.ordemServicoId, itemId }, kit, c, quantidade, ordem, custos.get(c.produtoId) ?? null) });
  }
}

/** Cria o item da OS (serviço com materiais → snapshot + peças derivadas) no fim da lista. */
export async function criarItemOs(tx: Tx, osId: string, p: ItemOsPreparado, extra: Record<string, unknown> = {}) {
  const ultimo = await tx.osItemOrcamento.findFirst({ where: { ordemServicoId: osId }, orderBy: { ordem: "desc" }, select: { ordem: true } });
  const ordem = (ultimo?.ordem ?? -1) + 1 + (p.pecas.length ? 0 : 0);
  const item = await tx.osItemOrcamento.create({ data: { ...linha(p), ordemServicoId: osId, ordem, ...extra } });
  await gravarFilhos(tx, osId, item.id, p, ordem, extra);
  await materialDoProdutoAvulso(tx, item.id);
  return item;
}

/** Regrava um item de serviço da OS: valores, snapshot (apaga e recria) e peças derivadas (idem). */
export async function regravarItemOs(tx: Tx, osId: string, itemId: string, p: ItemOsPreparado) {
  const atual = await tx.osItemOrcamento.findFirst({ where: { id: itemId, ordemServicoId: osId }, select: { ordem: true } });
  // As peças derivadas caem com os materiais (FK CASCADE)
  await tx.osMaterial.deleteMany({ where: { osItemId: itemId } });
  const item = await tx.osItemOrcamento.update({ where: { id: itemId }, data: linha(p) });
  await gravarFilhos(tx, osId, itemId, p, atual?.ordem ?? 0, { equipamentoIds: item.equipamentoIds });
  await materialDoProdutoAvulso(tx, itemId);
  return item;
}

/**
 * Edição da linha como USO (descrição, quantidade, preço): grava os valores da linha. Do snapshot dos materiais, só
 * muda a quantidade dos que acompanham a do serviço, com a peça derivada de cada um.
 */
export async function atualizarValoresDoItemOs(tx: Tx, itemId: string, p: ItemOsPreparado) {
  const item = await tx.osItemOrcamento.update({ where: { id: itemId }, data: linha(p) });
  if (p.tipo === "SERVICO" && p.materiais.length) {
    // sem-empresa: a rota conferiu a OS e o item na empresa antes de chamar
    const gravados = await tx.osMaterial.findMany({ where: { osItemId: itemId }, orderBy: { ordem: "asc" }, select: { id: true, quantidade: true, quantidadePadrao: true } });
    for (const [i, g] of gravados.entries()) {
      const m = p.materiais[i];
      if (!m || (Number(g.quantidade) === m.quantidade && Number(g.quantidadePadrao) === m.quantidadePadrao)) continue;
      await tx.osMaterial.update({ where: { id: g.id }, data: { quantidade: m.quantidade, quantidadePadrao: m.quantidadePadrao } });
      const peca = p.pecas.find((x) => x.idxMaterial === i);
      // sem-empresa: a peça é a do material lido acima, do item já conferido
      if (peca) await tx.osItemOrcamento.updateMany({ where: { materialId: g.id }, data: { quantidade: peca.quantidade, valorUnitario: peca.valorUnitario, valorTotal: peca.valorTotal } });
    }
  }
  // O produto avulso: o material dele acompanha a quantidade
  await materialDoProdutoAvulso(tx, itemId);
  return item;
}

/** Include do item da OS com o snapshot e a peça de origem (o que a tela e a fatura leem). */
export const INCLUIR_ITEM_OS = { materiais: { orderBy: { ordem: "asc" } }, material: { select: { osItemId: true } } } as const;

/**
 * Custo na OS: antes de gravar um item (novo ou regravado), troca o `custoUnit` de cada material pelo custo decidido
 * AQUI (lib/os/custo → custoDoMaterialOs). Quem não vê custo nem recebe o campo; quem vê não consegue forjá-lo.
 */
export async function fixarCustosDosMateriaisOs(
  empresaId: string, osItemId: string | null,
  materiais: { produtoId?: string | null; custoUnit?: number | null }[] | undefined,
  db: Tx | typeof prisma = prisma,
) {
  if (!materiais?.length) return;
  const gravados = new Map<string, number | null>();
  if (osItemId) {
    const linhas = await db.osMaterial.findMany({ where: { osItemId, ordemServico: { empresaId } }, orderBy: { ordem: "asc" }, select: { produtoId: true, custoUnit: true } });
    for (const l of linhas) if (l.produtoId && !gravados.has(l.produtoId)) gravados.set(l.produtoId, l.custoUnit == null ? null : Number(l.custoUnit));
  }
  const novos = materiais.filter((m) => m.produtoId && !gravados.has(m.produtoId)).map((m) => m.produtoId!);
  const medios = novos.length ? await custosMedios(empresaId, novos, db) : new Map<string, number>();
  for (const m of materiais) m.custoUnit = custoDoMaterialOs(m, gravados, medios);
}
