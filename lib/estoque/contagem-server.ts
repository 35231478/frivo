/**
 * CONTAGEM DE ESTOQUE — acesso ao banco (regras puras em lib/estoque/contagem.ts). Empresa sempre a da sessão.
 *
 * Quem pode o quê (o servidor confere em cada função):
 *  - Estoque › Aprovar contagem: abrir, listar todas, ver a conferência (com saldo, diferença e valor), aprovar, pedir
 *    recontagem, trocar quem conta (aberta) e cancelar;
 *  - quem foi ESCOLHIDO para contar (com Estoque › Contar): ver a lista dele, contar (às cegas — nunca recebe saldo
 *    nem custo), incluir produto que não estava na lista e concluir.
 *
 * Contar é gravação por item, idempotente e tolerante à fila do celular: o mesmo item reenviado não duplica, e o que
 * chega atrasado (contado ANTES do que já está gravado) não sobrescreve o mais novo.
 */
import { codigoDoProduto } from "@/lib/produtos/codigo";
import { ignorarAcento } from "@/lib/busca-sem-acento";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { pode, permissoesDoUsuario, type Permissoes } from "@/lib/permissoes";
import { arred } from "@/lib/estoque/regras";
import { movimentar } from "@/lib/estoque/servidor";
import { custosMedios } from "@/lib/estoque/custo";
import { controlaEstoqueVeiculo, primeiroSaldoDoVeiculo, saldosDoVeiculo } from "@/lib/estoque/veiculo";
import { contasDoAlmoxarifado, registradoNoVeiculo } from "@/lib/estoque/contagem-almoxarifado";
import { movimentosDosLocais } from "@/lib/estoque/locais-movimentos";
import { hojeDiaCivil } from "@/lib/fuso";
import {
  diferencaDoItem, lerDataInventario, momentoDoInventario, nomeInventario, numeroContagem, resumoConferencia, rotuloLocal, valorDaDiferenca,
  MAX_PRODUTOS_INVENTARIO, type AbrirContagem, type DecidirContagem, type LancamentoContagem, type SituacaoContagem, type SituacaoItem,
} from "@/lib/estoque/contagem";
import { ordemDeContar } from "@/lib/estoque/contagem-fila";

type Tx = Prisma.TransactionClient;

export interface AtorContagem { empresaId: string; usuarioId: string; role?: string | null; permissoes?: Permissoes | null }

/** Recusa de regra (vira 4xx na API). `campo` = o erro cai no campo da tela. */
export class ErroContagem extends Error {
  constructor(msg: string, public status = 400, public campo?: string) { super(msg); }
}

export const podeAprovarContagem = (a: Pick<AtorContagem, "permissoes" | "role">) => pode(a.permissoes, "estoque", "aprovarContagem", a.role ?? undefined);
export const podeContar = (a: Pick<AtorContagem, "permissoes" | "role">) => pode(a.permissoes, "estoque", "contar", a.role ?? undefined);

/** A empresa tem local além do principal? O que está nele sai da conta de quem conta o principal */
export const temOutroLocal = async (db: Tx | typeof prisma, empresaId: string) =>
  !!(await db.localEstoque.findFirst({ where: { empresaId, principal: false }, select: { id: true } }));

/** Concluir espera a aprovação de outra pessoa? Desligado (padrão), concluir já ajusta o saldo, como no Conta Azul */
export async function inventarioComAprovacao(empresaId: string, db: Tx | typeof prisma = prisma): Promise<boolean> {
  return (await db.configuracao.findUnique({ where: { empresaId }, select: { aprovarInventario: true } }))?.aprovarInventario ?? false;
}

/** O nome do local contado (o principal, outro local ou a placa), por contagem */
async function nomesDosLocaisContados(empresaId: string, cs: readonly { localTipo: string; veiculoId: string | null }[]) {
  const ids = (tipo: string) => [...new Set(cs.filter((c) => c.localTipo === tipo).map((c) => c.veiculoId).filter((x): x is string => !!x))];
  const [veiculos, locais] = await Promise.all([
    prisma.veiculo.findMany({ where: { empresaId, id: { in: ids("VEICULO") } }, select: { id: true, placa: true } }),
    prisma.localEstoque.findMany({ where: { empresaId, OR: [{ id: { in: ids("LOCAL") } }, { principal: true }] }, select: { id: true, nome: true, principal: true } }),
  ]);
  const nomes = new Map([...veiculos.map((v) => [v.id, v.placa] as const), ...locais.map((l) => [l.id, l.nome] as const)]);
  const principal = locais.find((l) => l.principal)?.nome;
  return (c: { localTipo: string; veiculoId: string | null }) => rotuloLocal(c.localTipo, c.localTipo === "ALMOXARIFADO" ? principal : c.veiculoId ? nomes.get(c.veiculoId) : null);
}

/** Quanto havia de um produto num local que não é o principal, num momento */
export async function saldoDoLocalEm(db: Tx | typeof prisma, empresaId: string, localId: string, produtoId: string, quando: Date): Promise<number> {
  const movs = await movimentosDosLocais(db, empresaId, [produtoId]);
  return arred(movs.filter((m) => m.localId === localId && m.data <= quando).reduce((s, m) => s + m.quantidade, 0));
}

/** O saldo do razão num momento: o `saldo_apos` do último movimento até ali (sem movimento, 0). */
export async function saldoEm(db: Tx | typeof prisma, empresaId: string, produtoId: string, quando: Date): Promise<number> {
  const m = await db.movimentacaoEstoque.findFirst({
    where: { empresaId, produtoId, data: { lte: quando } },
    orderBy: [{ data: "desc" }, { criadoEm: "desc" }, { id: "desc" }], select: { saldoApos: true },
  });
  return m ? arred(Number(m.saldoApos)) : 0;
}

/**
 * A17: o "saldo do sistema" de um produto numa contagem de veículo (com o estoque do veículo ligado): o saldo do
 * veículo naquele momento (lib/estoque/veiculo). Sem contagem aprovada anterior (a PRIMEIRA contagem do veículo):
 * a contagem vira a base. O que já estava no veículo antes de o sistema saber não é sobra (vale a quantidade contada, sem
 * diferença), mas o que foi registrado nele e não foi achado é falta: o saldo é o registrado, e a diferença vira ajuste.
 */
async function saldoSistemaDoVeiculo(db: Tx | typeof prisma, empresaId: string, veiculoId: string, produtoId: string, contado: number, quando: Date): Promise<number> {
  const s = (await saldosDoVeiculo(empresaId, veiculoId, [produtoId], db, quando)).get(produtoId);
  if (s !== undefined) return s;
  return primeiroSaldoDoVeiculo(contado, (await registradoNoVeiculo(db, empresaId, veiculoId, [produtoId], quando)).get(produtoId));
}

/**
 * O saldo do sistema de cada item (id → saldo), com o que OUTRAS contagens do mesmo local corrigiram depois que ele foi
 * contado: o produto contado em duas contagens não é ajustado duas vezes. No veículo com estoque ligado, o saldo dele
 * naquele momento, relido (a base pode ser de outra contagem); no almoxarifado com ele ligado, a conta empresa − veículos,
 * também relida (lib/estoque/contagem-almoxarifado); no resto, o da hora da contagem mais esses ajustes.
 */
async function saldosCorrigidos(
  db: Tx | typeof prisma, c: { id: string; empresaId: string; localTipo: string; veiculoId: string | null; situacao: string },
  itens: { id: string; produtoId: string; quantidade: unknown; saldoSistema: unknown; contadoEm: Date | null; situacao: string }[],
): Promise<Map<string, number | null>> {
  const saldos = new Map(itens.map((i) => [i.id, i.saldoSistema == null ? null : arred(Number(i.saldoSistema))] as [string, number | null]));
  const pendentes = c.situacao === "CONFERENCIA" ? itens.filter((i) => i.situacao === "PENDENTE" && i.quantidade != null && i.contadoEm) : [];
  if (!pendentes.length) return saldos;
  const comVeiculos = await controlaEstoqueVeiculo(c.empresaId, db);
  if (c.localTipo === "ALMOXARIFADO" && (comVeiculos || await temOutroLocal(db, c.empresaId))) {
    const contas = await contasDoAlmoxarifado(db, c.empresaId, c.id, pendentes.map((i) => ({ id: i.id, produtoId: i.produtoId, contadoEm: i.contadoEm! })), { comVeiculos });
    for (const [id, conta] of contas) saldos.set(id, conta.esperado);
    return saldos;
  }
  const outros = await db.contagemEstoqueItem.findMany({
    where: { empresaId: c.empresaId, produtoId: { in: pendentes.map((i) => i.produtoId) }, situacao: "APROVADO", contagemId: { not: c.id }, contagem: { localTipo: c.localTipo, veiculoId: c.veiculoId } },
    select: { produtoId: true, aprovadoEm: true, movimentacaoId: true },
  });
  const mexidos = pendentes.filter((i) => outros.some((o) => o.produtoId === i.produtoId && o.aprovadoEm && o.aprovadoEm > i.contadoEm!));
  if (!mexidos.length) return saldos;
  if (c.localTipo === "VEICULO" && c.veiculoId && await controlaEstoqueVeiculo(c.empresaId, db)) {
    for (const i of mexidos) saldos.set(i.id, await saldoSistemaDoVeiculo(db, c.empresaId, c.veiculoId, i.produtoId, Number(i.quantidade), i.contadoEm!));
    return saldos;
  }
  const ajustes = await db.movimentacaoEstoque.findMany({
    where: { empresaId: c.empresaId, id: { in: outros.map((o) => o.movimentacaoId).filter((x): x is string => !!x) } }, select: { produtoId: true, quantidade: true, data: true },
  });
  for (const i of mexidos)
    saldos.set(i.id, arred((saldos.get(i.id) ?? 0) + ajustes.filter((a) => a.produtoId === i.produtoId && a.data > i.contadoEm!).reduce((s, a) => s + Number(a.quantidade), 0)));
  return saldos;
}

/* ───────── Quem pode contar (o seletor do Novo inventário) ───────── */
export async function pessoasQueContam(empresaId: string) {
  const us = await prisma.usuario.findMany({
    where: { empresaId, ativo: true },
    orderBy: { nome: "asc" },
    select: { id: true, nome: true, role: true, perfilAcesso: { select: { ativo: true, permissoes: true } } },
  });
  return us.filter((u) => pode(permissoesDoUsuario(u), "estoque", "contar", u.role)).map((u) => ({ id: u.id, nome: u.nome }));
}

/* ───────── Abrir ───────── */
export async function abrirContagem(ator: AtorContagem, d: AbrirContagem) {
  if (!podeAprovarContagem(ator)) throw new ErroContagem("Sem permissão para criar inventário. Fale com o administrador.", 403);
  const { empresaId } = ator;
  const pessoa = (await pessoasQueContam(empresaId)).find((p) => p.id === d.responsavelId);
  if (!pessoa) throw new ErroContagem("Escolha alguém ativo com a permissão Estoque › Contar.", 400, "responsavelId");
  const veiculoId = d.localTipo === "ALMOXARIFADO" ? null : d.veiculoId!;
  if (d.localTipo === "VEICULO" && !(await prisma.veiculo.findFirst({ where: { id: veiculoId!, empresaId }, select: { id: true } })))
    throw new ErroContagem("Veículo inválido. Escolha outro.", 400, "veiculoId");
  if (d.localTipo === "LOCAL" && !(await prisma.localEstoque.findFirst({ where: { id: veiculoId!, empresaId, principal: false, ativo: true }, select: { id: true } })))
    throw new ErroContagem("Local não encontrado. Escolha de novo.", 400, "veiculoId");
  const { data: dataInventario, erro: erroData } = lerDataInventario(d.dataInventario);
  if (erroData) throw new ErroContagem(erroData, 400, "dataInventario");
  const categoriaProdutoId = d.categoriaProdutoId || null;
  if (categoriaProdutoId && !(await prisma.categoriaProduto.findFirst({ where: { id: categoriaProdutoId, empresaId }, select: { id: true } })))
    throw new ErroContagem("Categoria inválida. Escolha outra.", 400, "categoriaProdutoId");

  const produtos = await prisma.produto.findMany({
    where: { empresaId, ativo: true, controlaEstoque: true, ...(categoriaProdutoId && { categoriaProdutoId }), ...(d.produtoIds && { id: { in: d.produtoIds } }) },
    orderBy: { nome: "asc" }, select: { id: true },
  });
  if (d.produtoIds && produtos.length !== new Set(d.produtoIds).size)
    throw new ErroContagem("Há produto inativo ou que não controla estoque na lista. Escolha os produtos de novo.", 400, "produtoIds");
  if (!produtos.length) throw new ErroContagem(categoriaProdutoId ? "Nenhum produto ativo que controla estoque nesta categoria." : "Nenhum produto ativo que controla estoque.", 400, categoriaProdutoId ? "categoriaProdutoId" : undefined);

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`contagem-estoque:${empresaId}`}))`;
    const ultimo = await tx.contagemEstoque.aggregate({ where: { empresaId }, _max: { numero: true } });
    const numero = (ultimo._max.numero ?? 0) + 1;
    const c = await tx.contagemEstoque.create({
      data: {
        empresaId, numero, localTipo: d.localTipo, veiculoId, categoriaProdutoId, responsavelId: pessoa.id,
        observacao: d.observacao?.trim() || null, criadoPorId: ator.usuarioId, descricao: d.descricao?.trim() || null, dataInventario,
      },
      select: { id: true, numero: true },
    });
    await tx.contagemEstoqueItem.createMany({ data: produtos.map((p) => ({ empresaId, contagemId: c.id, produtoId: p.id })) });
    return { id: c.id, numero: c.numero, itens: produtos.length };
  }, { timeout: 30_000 });
}

/* ───────── Carregar (com a trava de quem vê o quê) ───────── */
async function contagemDaEmpresa(db: Tx | typeof prisma, empresaId: string, id: string) {
  const c = await db.contagemEstoque.findFirst({ where: { id, empresaId } });
  if (!c) throw new ErroContagem("Inventário não encontrado. Atualize a página.", 404);
  return c;
}

/**
 * Os produtos para escolher no Novo inventário (ativos, que controlam estoque), por nome, SKU, código ou código de barras e
 * por categoria. `todos`: a lista inteira do filtro, para "Adicionar todos".
 */
export async function produtosParaInventario(ator: AtorContagem, f: { q?: string | null; categoriaId?: string | null; pagina?: number; todos?: boolean }) {
  if (!podeAprovarContagem(ator)) throw new ErroContagem("Sem permissão para criar inventário. Fale com o administrador.", 403);
  const t = (f.q ?? "").trim().slice(0, 100), cod = /^\d{1,9}$/.test(t) ? Number(t) : null;
  const where = await ignorarAcento<Prisma.ProdutoWhereInput>("Produto", ator.empresaId, {
    empresaId: ator.empresaId, ativo: true, controlaEstoque: true,
    ...(f.categoriaId && { categoriaProdutoId: f.categoriaId === "sem" ? null : f.categoriaId }),
    ...(t && { OR: [{ nome: { contains: t, mode: "insensitive" } }, { sku: { contains: t, mode: "insensitive" } }, { gtin: t }, ...(cod != null ? [{ codigo: cod }] : [])] }),
  });
  const total = await prisma.produto.count({ where });
  const pagina = Math.min(Math.max(1, f.pagina ?? 1), Math.max(1, Math.ceil(total / POR_PAGINA_PRODUTOS)));
  const itens = await prisma.produto.findMany({
    where, orderBy: [{ nome: "asc" }, { id: "asc" }], select: { id: true, nome: true, codigo: true, sku: true, unidade: true, categoriaProduto: { select: { nome: true } } },
    skip: f.todos ? 0 : (pagina - 1) * POR_PAGINA_PRODUTOS, take: f.todos ? MAX_PRODUTOS_INVENTARIO : POR_PAGINA_PRODUTOS,
  });
  return { total, pagina, porPagina: POR_PAGINA_PRODUTOS, itens: itens.map(({ categoriaProduto, ...p }) => ({ ...p, categoria: categoriaProduto?.nome ?? null })) };
}
const POR_PAGINA_PRODUTOS = 50;

/** Quem conta só vê/mexe na contagem dele; o gestor (aprovar) vê todas. */
function conferirAcesso(ator: AtorContagem, c: { responsavelId: string }, para: "contar" | "ver") {
  const gestor = podeAprovarContagem(ator);
  const contador = c.responsavelId === ator.usuarioId && podeContar(ator);
  if (para === "contar" ? !contador : !(gestor || contador)) throw new ErroContagem("Inventário não encontrado. Atualize a página.", 404);
  return { gestor, contador };
}

/** O cabeçalho (o mesmo para quem conta e para o gestor): número, local, categoria, quem conta, situação. */
async function cabecalho(c: { id: string; empresaId: string; numero: number; descricao?: string | null; dataInventario?: Date | null; origem?: string | null; localTipo: string; veiculoId: string | null; categoriaProdutoId: string | null; responsavelId: string; situacao: string; observacao: string | null; criadoEm: Date; concluidaEm: Date | null; aprovadaEm: Date | null; canceladaEm: Date | null; cancelamentoMotivo: string | null }) {
  const [local, categoria, responsavel] = await Promise.all([
    nomesDosLocaisContados(c.empresaId, [c]),
    c.categoriaProdutoId ? prisma.categoriaProduto.findFirst({ where: { id: c.categoriaProdutoId, empresaId: c.empresaId }, select: { nome: true } }) : null,
    prisma.usuario.findUnique({ where: { id: c.responsavelId }, select: { nome: true } }),
  ]);
  return {
    id: c.id, numero: numeroContagem(c.numero), nome: nomeInventario({ descricao: c.descricao, numero: numeroContagem(c.numero) }), dataInventario: c.dataInventario ?? hojeDiaCivil(c.criadoEm),
    planilha: c.origem === "PLANILHA", local: local(c), categoria: categoria?.nome ?? null,
    responsavelId: c.responsavelId, responsavel: responsavel?.nome ?? "", situacao: c.situacao as SituacaoContagem, observacao: c.observacao,
    criadoEm: c.criadoEm, concluidaEm: c.concluidaEm, aprovadaEm: c.aprovadaEm, canceladaEm: c.canceladaEm, cancelamentoMotivo: c.cancelamentoMotivo,
  };
}

/**
 * A tela de CONTAR (às cegas): os produtos, o que já foi contado e o que é para recontar — sem saldo e sem custo.
 * Na recontagem, só os itens a recontar aparecem.
 */
export async function contagemParaContar(ator: AtorContagem, id: string) {
  const c = await contagemDaEmpresa(prisma, ator.empresaId, id);
  conferirAcesso(ator, c, "contar");
  const recontagem = c.situacao === "ABERTA" && (await prisma.contagemEstoqueItem.count({ where: { contagemId: id, situacao: "RECONTAR" } })) > 0;
  const itens = await prisma.contagemEstoqueItem.findMany({
    where: { contagemId: id, ...(recontagem && { OR: [{ situacao: "RECONTAR" }, { recontagens: { gt: 0 } }] }) },
    orderBy: { produto: { nome: "asc" } },
    select: { id: true, produtoId: true, quantidade: true, situacao: true, incluido: true, produto: { select: { nome: true, codigo: true, sku: true, gtin: true, unidade: true, localEstoque: true } } },
  });
  return {
    ...(await cabecalho(c)), recontagem, comAprovacao: await inventarioComAprovacao(ator.empresaId),
    itens: itens.map((i) => ({
      id: i.id, produtoId: i.produtoId, nome: i.produto.nome, codigo: codigoDoProduto(i.produto), gtin: i.produto.gtin, unidade: i.produto.unidade,
      onde: c.localTipo === "ALMOXARIFADO" ? i.produto.localEstoque?.trim() || null : null,
      quantidade: i.quantidade == null ? null : arred(Number(i.quantidade)), recontar: i.situacao === "RECONTAR", incluido: i.incluido,
    })).sort(ordemDeContar),
  };
}

/** Produtos que quem conta pode INCLUIR (não estão na contagem): por nome, código ou código de barras. */
export async function buscarParaIncluir(ator: AtorContagem, id: string, q: string) {
  const c = await contagemDaEmpresa(prisma, ator.empresaId, id);
  conferirAcesso(ator, c, "contar");
  const t = q.trim().slice(0, 100);
  if (!t) return [];
  const cod = /^\d{1,9}$/.test(t) ? Number(t) : null;
  const ps = await prisma.produto.findMany({
    where: await ignorarAcento<Prisma.ProdutoWhereInput>("Produto", ator.empresaId, {
      // Anotações 01/12 (F): produto que não controla estoque não entra na contagem (nem incluído por quem conta)
      empresaId: ator.empresaId, ativo: true, controlaEstoque: true,
      OR: [{ nome: { contains: t, mode: "insensitive" } }, { sku: { contains: t, mode: "insensitive" } }, { gtin: t }, ...(cod != null ? [{ codigo: cod }] : [])],
      NOT: { contagemItens: { some: { contagemId: id } } },
    }),
    orderBy: { nome: "asc" }, take: 20, select: { id: true, nome: true, codigo: true, sku: true, gtin: true, unidade: true },
  });
  return ps.map(({ sku, ...p }) => ({ ...p, codigo: codigoDoProduto({ sku, codigo: p.codigo }) }));
}

/**
 * Grava os itens contados (a fila do celular manda em lote). Por item: o produto que não estava na lista entra
 * (incluído por quem conta); o saldo do sistema é o do razão NA HORA EM QUE FOI CONTADO; o que chega atrasado não
 * sobrescreve uma contagem mais nova. Devolve o que ficou gravado de cada um.
 */
export async function registrarContagem(ator: AtorContagem, id: string, itens: LancamentoContagem[], agora = new Date()) {
  return prisma.$transaction(async (tx) => {
    // Trava a contagem: concluir/cancelar/recontar não correm junto com a gravação
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`contagem-estoque-item:${id}`}))`;
    const c = await contagemDaEmpresa(tx, ator.empresaId, id);
    conferirAcesso(ator, c, "contar");
    if (c.situacao !== "ABERTA") throw new ErroContagem(c.situacao === "CANCELADA" ? "O inventário foi cancelado." : "O inventário já foi concluído. Atualize a página.", 409);
    // CT-3 (decidido 07/12): a diferença vale pelo CUSTO MÉDIO, o mesmo da lista do estoque (lib/estoque/custo)
    const custos = await custosMedios(ator.empresaId, itens.map((i) => i.produtoId), tx);
    // A17: contagem de VEÍCULO com "Controlar estoque do veículo" ligado compara com o saldo DO VEÍCULO (desligado: o
    // de sempre, o saldo do razão)
    const controla = await controlaEstoqueVeiculo(ator.empresaId, tx);
    const doLocal = c.localTipo === "LOCAL" ? c.veiculoId : null;
    const doVeiculo = c.localTipo === "VEICULO" && !!c.veiculoId && controla;
    const descontaLocais = c.localTipo === "ALMOXARIFADO" && (controla || await temOutroLocal(tx, ator.empresaId));
    // Decisão de 22/12: no almoxarifado, com a mesma configuração ligada, o que está nos veículos sai da conta
    const saldoDoLocal = async (itemId: string, l: LancamentoContagem, quando: Date) => {
      if (doLocal) return saldoDoLocalEm(tx, ator.empresaId, doLocal, l.produtoId, quando);
      if (doVeiculo) return saldoSistemaDoVeiculo(tx, ator.empresaId, c.veiculoId!, l.produtoId, l.quantidade, quando);
      if (descontaLocais) return (await contasDoAlmoxarifado(tx, ator.empresaId, id, [{ id: itemId, produtoId: l.produtoId, contadoEm: quando }], { comVeiculos: controla })).get(itemId)!.esperado;
      return saldoEm(tx, ator.empresaId, l.produtoId, quando);
    };
    const gravados: { produtoId: string; quantidade: number; ignorado?: boolean }[] = [];
    for (const l of itens) {
      const quando = momentoDoInventario(c, l.contadoEm, agora);
      let item = await tx.contagemEstoqueItem.findUnique({ where: { contagemId_produtoId: { contagemId: id, produtoId: l.produtoId } } });
      if (!item) {
        const p = await tx.produto.findFirst({ where: { id: l.produtoId, empresaId: ator.empresaId, ativo: true }, select: { id: true, controlaEstoque: true } });
        if (!p) throw new ErroContagem("Produto inválido. Escolha outro.", 400);
        if (!p.controlaEstoque) throw new ErroContagem("Este produto não controla estoque: não entra no inventário.", 400);
        item = await tx.contagemEstoqueItem.create({ data: { empresaId: ator.empresaId, contagemId: id, produtoId: p.id, incluido: true } });
      }
      if (item.situacao === "APROVADO") { gravados.push({ produtoId: l.produtoId, quantidade: Number(item.quantidade), ignorado: true }); continue; }
      // Mais novo já gravado (o aparelho reenviou um antigo): fica o mais novo
      if (item.contadoEm && item.contadoEm > quando && item.situacao !== "RECONTAR") {
        gravados.push({ produtoId: l.produtoId, quantidade: Number(item.quantidade), ignorado: true });
        continue;
      }
      await tx.contagemEstoqueItem.update({
        where: { id: item.id },
        data: {
          quantidade: l.quantidade, contadoEm: quando, contadoPorId: ator.usuarioId, situacao: "PENDENTE",
          saldoSistema: await saldoDoLocal(item.id, l, quando),
          custoUnitario: custos.get(l.produtoId) ?? null,
        },
      });
      gravados.push({ produtoId: l.produtoId, quantidade: arred(l.quantidade) });
    }
    if (!c.iniciadaEm) await tx.contagemEstoque.update({ where: { id }, data: { iniciadaEm: agora } });
    return gravados;
  }, { timeout: 30_000 });
}

/**
 * Quem conta conclui, e o saldo já é ajustado (padrão Conta Azul). Com "Inventário com aprovação de outra pessoa" ligado,
 * o inventário vai para a conferência de quem aprova e o saldo só muda lá.
 */
export async function concluirContagem(ator: AtorContagem, id: string, agora = new Date()) {
  return prisma.$transaction(async (tx) => {
    // A mesma ordem de travas de `decidirContagem`: uma decisão por vez na empresa e, depois, este inventário
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`contagem-estoque:${ator.empresaId}`}))`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`contagem-estoque-item:${id}`}))`;
    const c = await contagemDaEmpresa(tx, ator.empresaId, id);
    conferirAcesso(ator, c, "contar");
    if (c.situacao !== "ABERTA") throw new ErroContagem("O inventário não está em andamento.", 409);
    const contados = await tx.contagemEstoqueItem.count({ where: { contagemId: id, quantidade: { not: null } } });
    if (!contados) throw new ErroContagem("Conte ao menos um produto antes de concluir.", 400);
    // Recontagem que não foi refeita: o item fica sem contagem (não entra no ajuste)
    await tx.contagemEstoqueItem.updateMany({ where: { contagemId: id, situacao: "RECONTAR" }, data: { situacao: "PENDENTE" } });
    await tx.contagemEstoque.update({ where: { id }, data: { situacao: "CONFERENCIA", concluidaEm: agora } });
    if (await inventarioComAprovacao(ator.empresaId, tx)) return { ok: true, situacao: "CONFERENCIA" as const };
    await decidirNaTransacao(tx, ator, id, { aprovar: "todos" }, agora, true);
    return { ok: true, situacao: "APROVADA" as const };
  }, { timeout: 60_000 });
}

/* ───────── Conferência (gestor) ───────── */
/**
 * A conta que a conferência do almoxarifado mostra (empresa − veículos − outros locais = esperado). No item
 * já aprovado, só quando ela ainda fecha com o saldo gravado: contagem de antes da regra, ou de quando o estoque do
 * veículo estava desligado, continua mostrando o saldo com que foi aprovada.
 */
async function contasDaTela(
  c: { id: string; empresaId: string; localTipo: string }, itens: { id: string; produtoId: string; quantidade: unknown; contadoEm: Date | null; situacao: string; aprovadoEm: Date | null }[],
  saldos: Map<string, number | null>,
) {
  const porItem = new Map<string, { empresa: number; veiculos: number; locais: number; porVeiculo: { placa: string; quantidade: number }[] }>();
  const nada = { desconta: false, porItem, semContagem: [] as string[] };
  if (c.localTipo !== "ALMOXARIFADO") return nada;
  const comVeiculos = await controlaEstoqueVeiculo(c.empresaId);
  if (!comVeiculos && !(await temOutroLocal(prisma, c.empresaId))) return nada;
  const contas = await contasDoAlmoxarifado(prisma, c.empresaId, c.id, itens.filter((i) => i.quantidade != null && i.contadoEm)
    .map((i) => ({ id: i.id, produtoId: i.produtoId, contadoEm: i.contadoEm!, ate: i.situacao === "APROVADO" ? i.aprovadoEm : null })), { comVeiculos });
  const validas = [...contas].filter(([id, k]) => k.esperado === saldos.get(id));
  const ids = [...new Set(validas.flatMap(([, k]) => k.porVeiculo.map((v) => v.veiculoId)))];
  const placas = new Map((await prisma.veiculo.findMany({ where: { empresaId: c.empresaId, id: { in: ids } }, select: { id: true, placa: true } })).map((v) => [v.id, v.placa]));
  const placa = (id: string) => placas.get(id) ?? "Veículo excluído";
  for (const [id, k] of validas) porItem.set(id, { empresa: k.empresa, veiculos: k.veiculos, locais: k.locais, porVeiculo: k.porVeiculo.map((v) => ({ placa: placa(v.veiculoId), quantidade: v.quantidade })) });
  const semContagem = [...new Set(validas.flatMap(([, k]) => k.porVeiculo.filter((v) => v.semContagem).map((v) => placa(v.veiculoId))))].sort();
  return { desconta: porItem.size > 0, porItem, semContagem };
}

export async function conferenciaDaContagem(ator: AtorContagem, id: string) {
  if (!podeAprovarContagem(ator)) throw new ErroContagem("Inventário não encontrado. Atualize a página.", 404);
  const c = await contagemDaEmpresa(prisma, ator.empresaId, id);
  const itens = await prisma.contagemEstoqueItem.findMany({
    where: { contagemId: id }, orderBy: { produto: { nome: "asc" } },
    select: {
      id: true, produtoId: true, quantidade: true, saldoSistema: true, custoUnitario: true, situacao: true, incluido: true, recontagens: true,
      contadoEm: true, contadoPorId: true, aprovadoEm: true, aprovadoPorId: true, movimentacaoId: true,
      produto: { select: { id: true, nome: true, codigo: true, sku: true, unidade: true } },
    },
  });
  const saldos = await saldosCorrigidos(prisma, c, itens);
  const contas = await contasDaTela(c, itens, saldos);
  const linhas = itens.map((i) => {
    const base = { quantidade: i.quantidade == null ? null : arred(Number(i.quantidade)), saldoSistema: saldos.get(i.id) ?? null, custoUnitario: i.custoUnitario == null ? null : Number(i.custoUnitario) };
    return {
      id: i.id, produtoId: i.produto.id, nome: i.produto.nome, codigo: codigoDoProduto(i.produto), unidade: i.produto.unidade, ...base,
      diferenca: diferencaDoItem(base), valor: valorDaDiferenca(base), situacao: i.situacao as SituacaoItem, incluido: i.incluido,
      conta: contas.porItem.get(i.id) ?? null,
      recontagens: i.recontagens, contadoEm: i.contadoEm, aprovadoEm: i.aprovadoEm, aprovadoPorId: i.aprovadoPorId, movimentacaoId: i.movimentacaoId,
    };
  });
  const ids = [...new Set(itens.flatMap((i) => [i.aprovadoPorId, i.contadoPorId]).concat(c.aprovadoPorId, c.canceladoPorId, c.criadoPorId).filter((x): x is string => !!x))];
  const nomes = new Map((await prisma.usuario.findMany({ where: { id: { in: ids } }, select: { id: true, nome: true } })).map((u) => [u.id, u.nome]));
  return {
    ...(await cabecalho(c)),
    abertaPor: c.criadoPorId ? nomes.get(c.criadoPorId) ?? null : null,
    aprovadaPor: c.aprovadoPorId ? nomes.get(c.aprovadoPorId) ?? null : null,
    canceladaPor: c.canceladoPorId ? nomes.get(c.canceladoPorId) ?? null : null,
    resumo: resumoConferencia(linhas), comAprovacao: await inventarioComAprovacao(ator.empresaId),
    /** A contagem do almoxarifado desconta os veículos; `semContagem` = placas sem contagem aprovada de algum produto */
    descontaVeiculos: contas.desconta, veiculosSemContagem: contas.semContagem,
    /** Todos os produtos, para a tabela do resumo e a planilha */
    linhas: linhas.map((l) => ({ ...l, aprovadoPor: l.aprovadoPorId ? nomes.get(l.aprovadoPorId) ?? null : null })),
    /** Só as diferenças (contado ≠ sistema) */
    diferencas: linhas.filter((l) => l.diferenca != null && l.diferenca !== 0).map((l) => ({ ...l, aprovadoPor: l.aprovadoPorId ? nomes.get(l.aprovadoPorId) ?? null : null })),
    naoContados: linhas.filter((l) => l.quantidade == null).map((l) => ({ id: l.id, nome: l.nome, codigo: l.codigo, recontar: l.situacao === "RECONTAR" })),
  };
}

/**
 * O gestor decide: APROVAR (todas as diferenças pendentes ou as escolhidas) e/ou pedir RECONTAGEM de itens.
 * Aprovar lança, por item, o AJUSTE (origem Inventário) da diferença sobre o saldo de agora, com quem contou e quem
 * aprovou na observação. Sem diferença pendente e sem recontagem, a contagem fica APROVADA. Recontagem devolve a
 * contagem para quem conta, só com esses itens.
 */
export async function decidirContagem(ator: AtorContagem, id: string, d: DecidirContagem, agora = new Date()) {
  if (!podeAprovarContagem(ator)) throw new ErroContagem("Inventário não encontrado. Atualize a página.", 404);
  return prisma.$transaction((tx) => decidirNaTransacao(tx, ator, id, d, agora), { timeout: 60_000 });
}

/** `direto`: quem conta concluiu e o ajuste é na hora (sem outra pessoa aprovando) */
async function decidirNaTransacao(tx: Tx, ator: AtorContagem, id: string, d: DecidirContagem, agora: Date, direto = false) {
  // Uma decisão por vez na empresa: duas contagens do mesmo produto não lançam a mesma diferença juntas
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`contagem-estoque:${ator.empresaId}`}))`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`contagem-estoque-item:${id}`}))`;
  const c = await contagemDaEmpresa(tx, ator.empresaId, id);
  if (c.situacao !== "CONFERENCIA") throw new ErroContagem(c.situacao === "ABERTA" ? "O inventário ainda está em andamento." : "O inventário já foi encerrado. Atualize a página.", 409);
  const gravados = await tx.contagemEstoqueItem.findMany({
    where: { contagemId: id },
    select: { id: true, produtoId: true, quantidade: true, saldoSistema: true, contadoEm: true, situacao: true, contadoPorId: true, produto: { select: { nome: true } } },
  });
  const saldos = await saldosCorrigidos(tx, c, gravados);
  const itens = gravados.map((i) => ({ ...i, saldoSistema: saldos.get(i.id) ?? null }));
  // O saldo corrigido fica no item: a conferência de depois mostra a diferença que foi mesmo lançada
  for (const [n, i] of itens.entries())
    if (i.saldoSistema != null && i.saldoSistema !== Number(gravados[n].saldoSistema)) await tx.contagemEstoqueItem.update({ where: { id: i.id }, data: { saldoSistema: i.saldoSistema } });
  const porId = new Map(itens.map((i) => [i.id, i]));
  const pendentesComDiferenca = itens.filter((i) => i.situacao === "PENDENTE" && i.quantidade != null && arred(Number(i.quantidade) - Number(i.saldoSistema ?? 0)) !== 0);
  const recontar = [...new Set(d.recontar ?? [])];
  // Frente F (item 5): a contagem por planilha não tem quem reconte pelo celular: corrige-se a planilha e importa-se de novo
  if (recontar.length && c.origem === "PLANILHA")
    throw new ErroContagem("Inventário por planilha não tem recontagem: aprove o que está certo e cancele, ou importe uma planilha corrigida.", 409);
  for (const r of recontar) {
    const i = porId.get(r);
    if (!i) throw new ErroContagem("Item inválido. Atualize a página e tente de novo.", 400);
    if (i.situacao === "APROVADO") throw new ErroContagem(`${i.produto.nome}: já aprovado.`, 409);
  }
  const aprovar = d.aprovar === "todos"
    ? pendentesComDiferenca.filter((i) => !recontar.includes(i.id))
    : [...new Set(d.aprovar ?? [])].map((a) => {
      const i = porId.get(a);
      if (!i) throw new ErroContagem("Item inválido. Atualize a página e tente de novo.", 400);
      if (recontar.includes(a)) throw new ErroContagem(`${i.produto.nome}: aprovar ou recontar, não os dois.`, 400);
      if (i.situacao === "APROVADO") throw new ErroContagem(`${i.produto.nome}: já aprovado.`, 409);
      if (!pendentesComDiferenca.includes(i)) throw new ErroContagem(`${i.produto.nome}: sem diferença para aprovar.`, 400);
      return i;
    });

  const contadores = new Map((await tx.usuario.findMany({ where: { id: { in: [...new Set(aprovar.map((i) => i.contadoPorId).filter((x): x is string => !!x))] } }, select: { id: true, nome: true } })).map((u) => [u.id, u.nome]));
  const aprovador = (await tx.usuario.findUnique({ where: { id: ator.usuarioId }, select: { nome: true } }))?.nome ?? "";
  for (const i of aprovar) {
    const diferenca = arred(Number(i.quantidade) - Number(i.saldoSistema ?? 0));
    const r = await movimentar({
      empresaId: ator.empresaId, produtoId: i.produtoId, operacao: "DIFERENCA_CONTAGEM", valor: diferenca, usuarioId: ator.usuarioId, refId: id,
      localId: c.veiculoId, observacao: `Inventário ${numeroContagem(c.numero)} · contou ${contadores.get(i.contadoPorId ?? "") ?? "—"} · ${direto ? "concluiu" : "aprovou"} ${aprovador}`,
    }, tx);
    await tx.contagemEstoqueItem.update({ where: { id: i.id }, data: { situacao: "APROVADO", aprovadoEm: agora, aprovadoPorId: ator.usuarioId, movimentacaoId: r.movimentacao?.id ?? null } });
  }
  if (recontar.length) {
    await tx.contagemEstoqueItem.updateMany({ where: { id: { in: recontar } }, data: { situacao: "RECONTAR", quantidade: null, saldoSistema: null, contadoEm: null, recontagens: { increment: 1 } } });
    await tx.contagemEstoque.update({ where: { id }, data: { situacao: "ABERTA", concluidaEm: null } });
    return { situacao: "ABERTA" as const, aprovados: aprovar.length, recontar: recontar.length };
  }
  const faltam = pendentesComDiferenca.length - aprovar.length;
  if (faltam > 0) return { situacao: "CONFERENCIA" as const, aprovados: aprovar.length, recontar: 0 };
  // Tudo decidido: os itens sem diferença ficam confirmados (sem lançamento) e a contagem, aprovada
  await tx.contagemEstoqueItem.updateMany({ where: { contagemId: id, situacao: "PENDENTE", quantidade: { not: null } }, data: { situacao: "APROVADO", aprovadoEm: agora, aprovadoPorId: ator.usuarioId } });
  await tx.contagemEstoque.update({ where: { id }, data: { situacao: "APROVADA", aprovadaEm: agora, aprovadoPorId: ator.usuarioId } });
  return { situacao: "APROVADA" as const, aprovados: aprovar.length, recontar: 0 };
}

/** Cancelar antes de aprovar. Os itens já aprovados (aprovação item a item) continuam no razão: nada é desfeito. */
export async function cancelarContagem(ator: AtorContagem, id: string, motivo: string, agora = new Date()) {
  if (!podeAprovarContagem(ator)) throw new ErroContagem("Inventário não encontrado. Atualize a página.", 404);
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`contagem-estoque-item:${id}`}))`;
    const c = await contagemDaEmpresa(tx, ator.empresaId, id);
    if (c.situacao === "APROVADA" || c.situacao === "CANCELADA") throw new ErroContagem("O inventário já foi encerrado. Atualize a página.", 409);
    await tx.contagemEstoque.update({ where: { id }, data: { situacao: "CANCELADA", canceladaEm: agora, canceladoPorId: ator.usuarioId, cancelamentoMotivo: motivo.trim() } });
    return { ok: true };
  });
}

/**
 * ES-09 (varredura 16/12): "Trocar quem conta" enquanto a contagem está ABERTA (quem aprova contagem, como abrir e
 * cancelar). O que já foi contado fica; quem entra continua de onde parou. A pessoa nova precisa ter Estoque › Contar.
 */
export async function trocarQuemConta(ator: AtorContagem, id: string, responsavelId: string) {
  if (!podeAprovarContagem(ator)) throw new ErroContagem("Inventário não encontrado. Atualize a página.", 404);
  await contagemDaEmpresa(prisma, ator.empresaId, id);
  const pessoa = (await pessoasQueContam(ator.empresaId)).find((p) => p.id === responsavelId);
  if (!pessoa) throw new ErroContagem("Escolha alguém ativo com a permissão Estoque › Contar.", 400, "responsavelId");
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`contagem-estoque-item:${id}`}))`;
    const c = await contagemDaEmpresa(tx, ator.empresaId, id);
    if (c.situacao !== "ABERTA") throw new ErroContagem("Só o inventário em andamento troca quem conta.", 409);
    if (c.responsavelId !== pessoa.id) await tx.contagemEstoque.update({ where: { id }, data: { responsavelId: pessoa.id } });
    return { ok: true, responsavelId: pessoa.id, responsavel: pessoa.nome };
  });
}

/**
 * Anotações 01/12 (F): excluir a contagem que ninguém começou — nenhum item contado (nem aprovado). A que já tem
 * contagem não se exclui: cancela-se, com o motivo, e fica no histórico. Quem aprova contagem.
 */
export async function excluirContagem(ator: AtorContagem, id: string) {
  if (!podeAprovarContagem(ator)) throw new ErroContagem("Inventário não encontrado. Atualize a página.", 404);
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`contagem-estoque-item:${id}`}))`;
    const c = await contagemDaEmpresa(tx, ator.empresaId, id);
    if (c.situacao === "APROVADA") throw new ErroContagem("O inventário já foi concluído. Atualize a página.", 409);
    if (c.situacao === "CANCELADA") throw new ErroContagem("O inventário foi cancelado: ele fica no histórico, com o motivo.", 409);
    const contados = await tx.contagemEstoqueItem.count({ where: { contagemId: id, OR: [{ quantidade: { not: null } }, { situacao: "APROVADO" }] } });
    if (contados) throw new ErroContagem("Este inventário já tem produtos contados: use \"Cancelar inventário\", com o motivo.", 409);
    await tx.contagemEstoque.delete({ where: { id } });
    return { ok: true };
  });
}

/* ───────── Lista ───────── */
export async function listarContagens(ator: AtorContagem, filtro: { situacao?: string; q?: string; criadoEm?: { gte?: Date | null; lt?: Date | null } } = {}) {
  const gestor = podeAprovarContagem(ator);
  if (!gestor && !podeContar(ator)) return [];
  const situacao = ["ABERTA", "CONFERENCIA", "APROVADA", "CANCELADA"].includes(filtro.situacao ?? "") ? filtro.situacao : undefined;
  const cs = await prisma.contagemEstoque.findMany({
    where: { empresaId: ator.empresaId, ...(!gestor && { responsavelId: ator.usuarioId }), ...(situacao && { situacao }),
      ...((filtro.criadoEm?.gte || filtro.criadoEm?.lt) && { criadoEm: { ...(filtro.criadoEm.gte && { gte: filtro.criadoEm.gte }), ...(filtro.criadoEm.lt && { lt: filtro.criadoEm.lt }) } }) },
    orderBy: [{ numero: "desc" }],
    select: {
      id: true, numero: true, descricao: true, dataInventario: true, origem: true, localTipo: true, veiculoId: true, categoriaProdutoId: true, situacao: true, criadoEm: true, concluidaEm: true, aprovadaEm: true,
      responsavel: { select: { id: true, nome: true } },
      _count: { select: { itens: true } },
    },
  });
  const ids = cs.map((c) => c.id);
  const [contados, recontar, local, categorias] = await Promise.all([
    prisma.contagemEstoqueItem.groupBy({ by: ["contagemId"], where: { contagemId: { in: ids }, quantidade: { not: null } }, _count: { _all: true } }),
    prisma.contagemEstoqueItem.groupBy({ by: ["contagemId"], where: { contagemId: { in: ids }, situacao: "RECONTAR" }, _count: { _all: true } }),
    nomesDosLocaisContados(ator.empresaId, cs),
    prisma.categoriaProduto.findMany({ where: { empresaId: ator.empresaId, id: { in: cs.map((c) => c.categoriaProdutoId).filter((x): x is string => !!x) } }, select: { id: true, nome: true } }),
  ]);
  const nContados = new Map(contados.map((x) => [x.contagemId, x._count._all]));
  const nRecontar = new Map(recontar.map((x) => [x.contagemId, x._count._all]));
  const categoria = new Map(categorias.map((k) => [k.id, k.nome]));
  const linhas = cs.map((c) => ({
    id: c.id, numero: numeroContagem(c.numero), nome: nomeInventario({ descricao: c.descricao, numero: numeroContagem(c.numero) }),
    dataInventario: c.dataInventario ?? hojeDiaCivil(c.criadoEm), planilha: c.origem === "PLANILHA", local: local(c),
    categoria: c.categoriaProdutoId ? categoria.get(c.categoriaProdutoId) ?? null : null,
    responsavelId: c.responsavel.id, responsavel: c.responsavel.nome, minha: c.responsavel.id === ator.usuarioId, situacao: c.situacao as SituacaoContagem,
    itens: c._count.itens, contados: nContados.get(c.id) ?? 0, recontar: nRecontar.get(c.id) ?? 0,
    criadoEm: c.criadoEm, concluidaEm: c.concluidaEm, aprovadaEm: c.aprovadaEm,
  }));
  // A busca passa pelo que a lista mostra: o nome, o número, o local e quem conta
  const sem = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const termo = sem(filtro.q ?? "");
  return termo ? linhas.filter((l) => sem([l.nome, l.numero, l.local, l.categoria ?? "", l.responsavel].join(" ")).includes(termo)) : linhas;
}
