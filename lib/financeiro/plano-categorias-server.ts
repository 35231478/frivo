/**
 * Plano de categorias no banco (Contas a receber, PR 2). As regras puras estão em plano-categorias.ts.
 *
 * Nada aqui reescreve conta: criar o plano padrão só acrescenta grupos e categorias que faltam; classificar grava
 * tipo e grupo de categorias SEM tipo, escolhidas na tela; as categorias padrão são configuração.
 */
import { Prisma } from "@prisma/client";
import { mesmoNome } from "@/lib/busca-sem-acento";
import { prisma } from "@/lib/prisma";
import { lerMapa } from "@/lib/tecnico/despesas";
import {
  chaveCategoria, CODIGO_GRUPO_VALIDO, ehTipoCategoria, MAX_CODIGO, MSG_CODIGO_GRUPO, OPERACOES_DA_TELA, OPERACOES_PADRAO, operacaoPadrao, PLANO_PADRAO, usoEmDespesa, usoEmReceita,
  type TipoCategoria, type UsoCategoria,
} from "@/lib/financeiro/plano-categorias";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";
import { comMesAberto, recusaComo } from "@/lib/financeiro/mes-fechado-server";
import { categoriaDeProduto } from "@/lib/financeiro/lancamento";
import { principalDoRateio, rateioEmPercentual, trocarCategoriaNoRateio, type LinhaRateio } from "@/lib/financeiro/rateio";
import { gravarRateio, lerRateio } from "@/lib/financeiro/rateio-receber-server";
import { gravarRateioPagar, lerRateioPagar } from "@/lib/financeiro/rateio-pagar-server";

type Db = Prisma.TransactionClient | typeof prisma;

export class ErroPlano extends Error {
  constructor(msg: string, readonly status = 400) { super(msg); }
}

export const CAMPOS_CATEGORIA = { id: true, nome: true, cor: true, ativo: true, tipo: true, grupo: true, grupoId: true, codigo: true } as const;

/* ───────────────────────── Plano padrão ───────────────────────── */

/**
 * Acrescenta o plano padrão: o grupo que falta (mesmo tipo e mesmo código, ou mesmo nome) e, dentro dele, a
 * categoria que falta (nenhuma do mesmo tipo, ou sem tipo, com o mesmo nome). Idempotente: rodar de novo não
 * cria nada. Não toca no que existe — categoria antiga com o mesmo nome continua onde está (a aba A classificar
 * sugere o grupo).
 */
export async function criarPlanoPadrao(db: Db, empresaId: string): Promise<{ grupos: number; categorias: number }> {
  const existentes = await db.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, tipo: true, grupo: true, codigo: true } });
  let grupos = 0, categorias = 0;
  for (const g of PLANO_PADRAO) {
    let grupo = existentes.find((c) => c.grupo && c.tipo === g.tipo && c.codigo === g.codigo)
      ?? existentes.find((c) => c.grupo && c.tipo === g.tipo && chaveCategoria(c.nome) === chaveCategoria(g.nome));
    if (!grupo) {
      grupo = await db.categoriaFinanceira.create({ data: { empresaId, nome: g.nome, tipo: g.tipo, grupo: true, codigo: g.codigo }, select: { id: true, nome: true, tipo: true, grupo: true, codigo: true } });
      existentes.push(grupo);
      grupos++;
    }
    for (const nome of g.categorias) {
      const k = chaveCategoria(nome);
      if (existentes.some((c) => !c.grupo && (c.tipo === g.tipo || !c.tipo) && chaveCategoria(c.nome) === k)) continue;
      const nova = await db.categoriaFinanceira.create({ data: { empresaId, nome, tipo: g.tipo, grupoId: grupo.id }, select: { id: true, nome: true, tipo: true, grupo: true, codigo: true } });
      existentes.push(nova);
      categorias++;
    }
  }
  return { grupos, categorias };
}

/* ───────────────────────── Criar e editar (grupo ou categoria) ───────────────────────── */

export interface DadosCategoria { nome: string; tipo: TipoCategoria; grupo: boolean; grupoId: string | null; codigo: string | null; cor?: string | null }

async function grupoValido(db: Db, empresaId: string, grupoId: string, tipo: TipoCategoria) {
  const g = await db.categoriaFinanceira.findFirst({ where: { id: grupoId, empresaId }, select: { grupo: true, tipo: true, ativo: true } });
  if (!g || !g.grupo) throw new ErroPlano("Grupo inválido. Escolha outro.");
  if (g.tipo !== tipo) throw new ErroPlano(`O grupo é ${tipo === "RECEITA" ? "de despesa" : "de receita"}. Escolha um grupo do mesmo tipo.`);
}

function conferirCodigo(d: Pick<DadosCategoria, "grupo" | "codigo">) {
  if (!d.grupo || !d.codigo) return;
  if (d.codigo.length > MAX_CODIGO || !CODIGO_GRUPO_VALIDO.test(d.codigo)) throw new ErroPlano(MSG_CODIGO_GRUPO);
}

/**
 * Nome repetido no mesmo lado e no mesmo grupo (sem caixa, sem acento e sem espaço sobrando) = 409, como os centros de custo.
 * Antes o Enter repetido no formulário gravava várias "Aluguel" no mesmo grupo, em linhas separadas na DRE (caçada C-4).
 */
async function conferirNomeRepetido(db: Db, empresaId: string, d: { nome: string; tipo: string | null; grupo: boolean; grupoId: string | null }, menosId?: string) {
  const igual = await db.categoriaFinanceira.findFirst({
    where: { empresaId, tipo: d.tipo, grupo: d.grupo, ...(d.grupo ? {} : { grupoId: d.grupoId }), ...(await mesmoNome("categoriaFinanceira", empresaId, d.nome, db)), ...(menosId ? { id: { not: menosId } } : {}) },
    select: { ativo: true },
  });
  if (igual) throw new ErroPlano(`Já existe ${d.grupo ? "um grupo" : "uma categoria"} "${d.nome.trim()}" aqui${igual.ativo ? "" : " (inativa: reative em vez de criar outra)"}.`, 409);
}

export async function criarCategoria(empresaId: string, d: DadosCategoria) {
  conferirCodigo(d);
  if (!d.grupo && d.grupoId) await grupoValido(prisma, empresaId, d.grupoId, d.tipo);
  // A trava por empresa faz a conferência e a gravação andarem juntas: dois envios ao mesmo tempo não passam os dois
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`categoria-nova:${empresaId}`}))`;
    await conferirNomeRepetido(tx, empresaId, { nome: d.nome, tipo: d.tipo, grupo: d.grupo, grupoId: d.grupo ? null : d.grupoId ?? null });
    return tx.categoriaFinanceira.create({
      data: { empresaId, nome: d.nome, tipo: d.tipo, grupo: d.grupo, grupoId: d.grupo ? null : d.grupoId, codigo: d.grupo ? d.codigo : null, ...(d.cor ? { cor: d.cor } : {}) },
      select: CAMPOS_CATEGORIA,
    });
  });
}

/**
 * Editar: nome, cor, código (grupo) e grupo (categoria). Mudar o tipo só vale para categoria fora de grupo
 * (classificar) — a de um grupo muda de lado trocando de grupo; grupo não muda de tipo (as categorias dele iriam
 * junto sem ninguém ver).
 */
export async function editarCategoria(empresaId: string, id: string, d: Partial<DadosCategoria>) {
  const atual = await prisma.categoriaFinanceira.findFirst({ where: { id, empresaId }, select: { nome: true, grupo: true, tipo: true, grupoId: true } });
  if (!atual) throw new ErroPlano("Categoria não encontrada. Atualize a página.", 404);
  const tipo = d.tipo ?? (atual.tipo as TipoCategoria | null);
  if (atual.grupo && d.tipo && d.tipo !== atual.tipo) throw new ErroPlano("Um grupo não muda de tipo. Crie o grupo no outro lado e mova as categorias.");
  conferirCodigo({ grupo: atual.grupo, codigo: d.codigo ?? null });
  const grupoId = d.grupoId === undefined ? undefined : d.grupoId || null;
  if (!atual.grupo && grupoId) {
    if (!tipo) throw new ErroPlano("Escolha o tipo da categoria.");
    await grupoValido(prisma, empresaId, grupoId, tipo);
  }
  // Mudou de lado e o grupo antigo é do outro lado: sai do grupo
  const saiDoGrupo = !atual.grupo && grupoId === undefined && d.tipo && d.tipo !== atual.tipo && atual.grupoId;
  // Caçada FI2-4: renomear, mover de grupo ou mudar de lado passa pela mesma conferência de nome repetido do criar
  // (antes, editar "Aluguel 2" para "Aluguel" deixava duas "Aluguel" no grupo, em linhas separadas na DRE)
  const mudaOndeFica = d.nome !== undefined || grupoId !== undefined || (d.tipo !== undefined && !atual.grupo);
  return prisma.$transaction(async (tx) => {
    if (mudaOndeFica) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`categoria-nova:${empresaId}`}))`;
      const grupoFinal = atual.grupo ? null : grupoId !== undefined ? grupoId : saiDoGrupo ? null : atual.grupoId;
      const tipoFinal = atual.grupo ? atual.tipo : (d.tipo ?? atual.tipo);
      await conferirNomeRepetido(tx, empresaId, { nome: d.nome ?? atual.nome, tipo: tipoFinal, grupo: atual.grupo, grupoId: grupoFinal }, id);
    }
    return tx.categoriaFinanceira.update({
    where: { id },
    data: {
      ...(d.nome !== undefined && { nome: d.nome }),
      ...(d.cor && { cor: d.cor }),
      ...(d.tipo !== undefined && !atual.grupo && { tipo: d.tipo }),
      ...(atual.grupo && d.codigo !== undefined && { codigo: d.codigo || null }),
      ...(!atual.grupo && grupoId !== undefined && { grupoId }),
      ...(saiDoGrupo && { grupoId: null }),
    },
    select: CAMPOS_CATEGORIA,
    });
  });
}

/**
 * Excluir: grupo só vazio; categoria sem uso nenhum sai de vez; com uso, fica inativa (as contas continuam
 * ligadas a ela, e o seletor não a oferece mais). Devolve o que aconteceu.
 */
export async function excluirCategoria(empresaId: string, id: string, usuarioId?: string | null): Promise<"excluida" | "inativada"> {
  const atual = await prisma.categoriaFinanceira.findFirst({ where: { id, empresaId }, select: { nome: true, grupo: true } });
  const trilha = (acao: string, mudancas: string[] = []) => registrarTrilha({ empresaId, usuarioId, grupo: "CADASTRO_FINANCEIRO", acao, nome: atual?.nome, mudancas });
  if (!atual) throw new ErroPlano("Categoria não encontrada. Atualize a página.", 404);
  if (atual.grupo) {
    const dentro = await prisma.categoriaFinanceira.count({ where: { empresaId, grupoId: id } });
    if (dentro) throw new ErroPlano(`O grupo tem ${dentro} categoria${dentro > 1 ? "s" : ""}. Mova ou exclua as categorias antes.`, 409);
    await prisma.categoriaFinanceira.delete({ where: { id } });
    await trilha("Excluiu o grupo de categorias");
    return "excluida";
  }
  const uso = (await usoDasCategorias(empresaId, [id])).get(id);
  const usada = !!uso && Object.values(uso).some((n) => n > 0);
  if (usada) {
    await prisma.categoriaFinanceira.update({ where: { id }, data: { ativo: false } });
    await trilha("Inativou a categoria financeira", ["Situação: Ativo → Inativo"]);
    return "inativada";
  }
  await prisma.categoriaFinanceira.delete({ where: { id } });
  await trilha("Excluiu a categoria financeira");
  return "excluida";
}

/* ───────────────────────── Alterar e excluir (a categoria em uso) ───────────────────────── */

/** O que a janela de excluir mostra: onde a categoria é usada e de quais operações ela é a padrão */
export async function usoParaExcluir(empresaId: string, id: string, db: Db = prisma): Promise<{ uso: UsoCategoria; operacoes: string[] }> {
  const c = await db.categoriaFinanceira.findFirst({ where: { id, empresaId, grupo: false }, select: { id: true } });
  if (!c) throw new ErroPlano("Categoria não encontrada. Atualize a página.", 404);
  const [uso, padroes] = await Promise.all([
    usoDasCategorias(empresaId, [id], db), db.categoriaPadrao.findMany({ where: { empresaId, categoriaId: id }, select: { operacao: true } }),
  ]);
  return { uso: uso.get(id) ?? vazio(), operacoes: OPERACOES_DA_TELA.filter((o) => padroes.some((p) => p.operacao === o.id)).map((o) => o.rotulo) };
}

const linhasDaRegra = (json: unknown) => (Array.isArray(json) ? (json as LinhaRateio[]).map((l) => ({ ...l, centros: l.centros ?? [] })) : []);
const LISTADAS = 5;

/**
 * Alterar e excluir categoria, como no Conta Azul: tudo o que usa a categoria passa para a nova (lançamentos com o
 * rateio, repetições, contratos, notas de compra, fornecedores, despesas de campo e regras da conciliação) e a antiga
 * sai de vez. Tudo ou nada, numa transação. A que é padrão de uma operação recusa: antes se troca em Configurar
 * categorias financeiras padrão. Valor, data e baixa não mudam. Com lançamento em mês fechado, recusa: a DRE dele mudaria.
 */
export async function alterarEExcluirCategoria(empresaId: string, id: string, novaId: string, usuarioId?: string | null): Promise<{ movidos: UsoCategoria; nova: string }> {
  if (id === novaId) throw new ErroPlano("Escolha outra categoria: esta é a que vai sair.");
  const usam = { OR: [{ categoriaId: id }, { rateios: { some: { categoriaId: id } } }] };
  const r = await recusaComo((m) => new ErroPlano(m, 409), () => prisma.$transaction((tx) => comMesAberto(tx, empresaId, { receber: usam, pagar: usam }, async () => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`categoria-nova:${empresaId}`}))`;
    const cats = await tx.categoriaFinanceira.findMany({ where: { empresaId, id: { in: [id, novaId] } }, select: { id: true, nome: true, tipo: true, grupo: true, ativo: true } });
    const velha = cats.find((c) => c.id === id), nova = cats.find((c) => c.id === novaId);
    if (!velha || velha.grupo) throw new ErroPlano("Categoria não encontrada. Atualize a página.", 404);
    if (!nova || nova.grupo || !nova.ativo) throw new ErroPlano("Escolha uma categoria ativa para receber os lançamentos.");
    const { uso: movidos, operacoes } = await usoParaExcluir(empresaId, id, tx);
    if (operacoes.length) throw new ErroPlano(`Ela é a categoria padrão de ${operacoes.join(", ")}. Troque em Configurar categorias financeiras padrão antes de excluir.`, 409);
    // A nova é do mesmo lado; a antiga sem tipo, usada nos dois lados, só cabe em outra sem tipo
    if (velha.tipo ? nova.tipo !== velha.tipo : nova.tipo) {
      const lado = velha.tipo ?? (usoEmReceita(movidos) && usoEmDespesa(movidos) ? null : usoEmReceita(movidos) ? "RECEITA" : usoEmDespesa(movidos) ? "DESPESA" : nova.tipo);
      if (nova.tipo !== lado) throw new ErroPlano(lado ? `Escolha uma categoria ${lado === "RECEITA" ? "de receita" : "de despesa"}.` : "Ela é usada em receita e em despesa. Classifique antes, ou escolha outra a classificar.");
    }

    // O rateio com as duas categorias junta as linhas; onde a divisão por centro se perderia, nada muda e a pessoa ajusta
    const presos: string[] = [];
    const rRec = await tx.contaReceberRateio.findMany({ where: { empresaId, categoriaId: id, contaReceber: { rateios: { some: { categoriaId: novaId } } } }, select: { contaReceberId: true, contaReceber: { select: { numero: true } } } });
    for (const x of rRec) {
      const linhas = trocarCategoriaNoRateio(await lerRateio(tx, x.contaReceberId), id, novaId);
      if (!linhas) { presos.push(x.contaReceber.numero); continue; }
      const p = principalDoRateio(linhas);
      await gravarRateio(tx, { empresaId, contaId: x.contaReceberId, linhas: linhas.length > 1 ? linhas : [] });
      const nome = p.categoriaId === novaId ? nova.nome : (await tx.categoriaFinanceira.findUnique({ where: { id: p.categoriaId! }, select: { nome: true } }))?.nome ?? null;
      await tx.contaReceber.update({ where: { id: x.contaReceberId }, data: { categoriaId: p.categoriaId, categoria: nome, centroCustoId: p.centroCustoId } });
    }
    const rPag = await tx.contaPagarRateio.findMany({ where: { empresaId, categoriaId: id, contaPagar: { rateios: { some: { categoriaId: novaId } } } }, select: { contaPagarId: true, contaPagar: { select: { numero: true } } } });
    for (const x of rPag) {
      const linhas = trocarCategoriaNoRateio(await lerRateioPagar(tx, x.contaPagarId), id, novaId);
      if (!linhas) { presos.push(x.contaPagar.numero); continue; }
      const p = principalDoRateio(linhas);
      await gravarRateioPagar(tx, { empresaId, contaId: x.contaPagarId, linhas: linhas.length > 1 ? linhas : [] });
      await tx.contaPagar.update({ where: { id: x.contaPagarId }, data: { categoriaId: p.categoriaId, centroCustoId: p.centroCustoId } });
    }
    // As regras que se repetem guardam o rateio em JSON, sem ligação no banco
    const comRateio = { empresaId, rateio: { not: Prisma.DbNull } } as const;
    for (const x of await tx.contaReceberRecorrencia.findMany({ where: comRateio, select: { id: true, descricao: true, rateio: true } })) {
      const atuais = linhasDaRegra(x.rateio);
      if (!atuais.some((l) => l.categoriaId === id)) continue;
      const linhas = trocarCategoriaNoRateio(atuais, id, novaId);
      if (!linhas) { presos.push(`a repetição “${x.descricao}”`); continue; }
      // Aqui a regra guarda só os %: a maior linha é a de maior %
      const p = principalDoRateio(linhas.map((l) => ({ ...l, valor: l.percentual, centros: l.centros.map((c) => ({ ...c, valor: c.percentual })) })));
      await tx.contaReceberRecorrencia.update({ where: { id: x.id }, data: { categoriaId: p.categoriaId, centroCustoId: p.centroCustoId, rateio: linhas.length > 1 ? rateioEmPercentual(linhas) : Prisma.DbNull } });
    }
    for (const x of await tx.contaPagarRecorrencia.findMany({ where: comRateio, select: { id: true, descricao: true, rateio: true } })) {
      const atuais = linhasDaRegra(x.rateio);
      if (!atuais.some((l) => l.categoriaId === id)) continue;
      const linhas = trocarCategoriaNoRateio(atuais, id, novaId);
      if (!linhas) { presos.push(`a repetição “${x.descricao}”`); continue; }
      const p = principalDoRateio(linhas);
      await tx.contaPagarRecorrencia.update({ where: { id: x.id }, data: { categoriaId: p.categoriaId, centroCustoId: p.centroCustoId, rateio: linhas.length > 1 ? linhas as unknown as Prisma.InputJsonValue : Prisma.DbNull } });
    }
    if (presos.length) {
      const lista = presos.slice(0, LISTADAS).join(", ") + (presos.length > LISTADAS ? ` e mais ${presos.length - LISTADAS}` : "");
      throw new ErroPlano(`O rateio de ${lista} já tem as duas categorias, com centros de custo diferentes. Ajuste antes de excluir.`, 409);
    }

    const onde = { empresaId, categoriaId: id }, para = { categoriaId: novaId };
    await tx.contaReceberRateio.updateMany({ where: onde, data: para });
    await tx.contaPagarRateio.updateMany({ where: onde, data: para });
    await tx.contaReceber.updateMany({ where: onde, data: { ...para, categoria: nova.nome } });
    await tx.contaPagar.updateMany({ where: onde, data: para });
    await tx.contaReceberRecorrencia.updateMany({ where: onde, data: para });
    await tx.contaPagarRecorrencia.updateMany({ where: onde, data: para });
    await tx.notaCompra.updateMany({ where: onde, data: para });
    await tx.contrato.updateMany({ where: onde, data: para });
    await tx.orcamento.updateMany({ where: onde, data: para });
    await tx.pedidoCompraInterno.updateMany({ where: onde, data: para });
    await tx.conciliacaoAutomacao.updateMany({ where: onde, data: para });
    await tx.fornecedor.updateMany({ where: { empresaId, categoriaPadraoId: id }, data: { categoriaPadraoId: novaId } });
    const cfg = await tx.configuracao.findUnique({ where: { empresaId }, select: { despesasCampoCategorias: true } });
    const mapa = lerMapa(cfg?.despesasCampoCategorias);
    if (Object.values(mapa).includes(id)) {
      await tx.configuracao.update({ where: { empresaId }, data: { despesasCampoCategorias: Object.fromEntries(Object.entries(mapa).map(([k, v]) => [k, v === id ? novaId : v])) } });
    }
    await tx.categoriaFinanceira.delete({ where: { id } });
    return { movidos, nova: nova.nome, nome: velha.nome };
  }), { timeout: 60_000, maxWait: 10_000 }));
  await registrarTrilha({ empresaId, usuarioId, grupo: "CADASTRO_FINANCEIRO", acao: "Alterou e excluiu a categoria financeira", nome: r.nome, mudancas: [`Lançamentos e contratos: ${r.nome} → ${r.nova}`] });
  return { movidos: r.movidos, nova: r.nova };
}

/* ───────────────────────── Classificar (aba A classificar) ───────────────────────── */

export interface Classificacao { id: string; tipo: TipoCategoria; grupoId: string | null }

/**
 * Grava tipo e grupo SÓ de categorias sem tipo da empresa (as de antes do plano). Nenhuma conta muda: as contas
 * do outro lado continuam ligadas e aparecem com o aviso até alguém trocar.
 */
export async function classificarCategorias(empresaId: string, itens: readonly Classificacao[]): Promise<number> {
  if (!itens.length) return 0;
  return prisma.$transaction(async (tx) => {
    const alvo = await tx.categoriaFinanceira.findMany({ where: { empresaId, id: { in: itens.map((i) => i.id) } }, select: { id: true, tipo: true, grupo: true } });
    let n = 0;
    for (const it of itens) {
      const c = alvo.find((a) => a.id === it.id);
      if (!c || c.grupo) throw new ErroPlano("Categoria inválida. Escolha outra.");
      if (c.tipo) continue; // já classificada (outra pessoa, ao mesmo tempo): não muda
      if (!ehTipoCategoria(it.tipo)) throw new ErroPlano("Escolha Receita ou Despesa.");
      if (it.grupoId) await grupoValido(tx, empresaId, it.grupoId, it.tipo);
      const r = await tx.categoriaFinanceira.updateMany({ where: { id: it.id, empresaId, tipo: null }, data: { tipo: it.tipo, grupoId: it.grupoId } });
      n += r.count;
    }
    return n;
  });
}

/* ───────────────────────── Categorias padrão ───────────────────────── */

/** A categoria configurada para a operação (ativa e categoria de verdade), ou null: a conta nasce sem */
export async function categoriaPadraoId(db: Db, empresaId: string, operacao: string): Promise<string | null> {
  const p = await db.categoriaPadrao.findUnique({
    where: { empresaId_operacao: { empresaId, operacao } },
    select: { categoria: { select: { id: true, ativo: true, grupo: true } } },
  });
  if (p) return p.categoria.ativo && !p.categoria.grupo ? p.categoria.id : null;
  return operacao === "CONTRATO" && !(await db.categoriaPadrao.count({ where: { empresaId } })) ? contratoDeAntes(db, empresaId) : null;
}

/**
 * A categoria da receita que nasce de um orçamento ou de uma medição. Só com produtos, é a de "Venda só de produtos": a
 * configurada ou, na empresa que ainda não configurou, a categoria de venda de produtos do plano. Sem nenhuma das duas, a da operação.
 */
export async function categoriaDaReceitaId(db: Db, empresaId: string, operacao: "ORCAMENTO" | "MEDICAO", soProdutos: boolean): Promise<string | null> {
  if (soProdutos) {
    const produto = await categoriaPadraoId(db, empresaId, "VENDA_PRODUTO")
      ?? categoriaDeProduto(await db.categoriaFinanceira.findMany({ where: { empresaId, ativo: true, grupo: false }, select: { id: true, nome: true, tipo: true }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }] }))?.id;
    if (produto) return produto;
  }
  return categoriaPadraoId(db, empresaId, operacao);
}

/**
 * A regra de antes do plano de categorias: a conta de contrato pegava a categoria ATIVA chamada exatamente
 * "Contrato" (a mais antiga). Vale enquanto a empresa não grava nenhuma categoria padrão, então o PR não depende do
 * SQL de dados (prisma/sql/2027-05-17_plano_categorias_dados.sql), que só grava essa mesma escolha como configuração.
 */
async function contratoDeAntes(db: Db, empresaId: string): Promise<string | null> {
  const c = await db.categoriaFinanceira.findFirst({
    where: { empresaId, nome: "Contrato", ativo: true, grupo: false, OR: [{ tipo: null }, { tipo: "RECEITA" }] },
    orderBy: [{ criadoEm: "asc" }, { id: "asc" }], select: { id: true },
  });
  return c?.id ?? null;
}

/** D1: a padrão de mensalidade de contrato com o nome (a ficha e o formulário do contrato dizem qual vale), ou null */
export async function categoriaPadraoDoContrato(empresaId: string): Promise<{ id: string; nome: string } | null> {
  const id = await categoriaPadraoId(prisma, empresaId, "CONTRATO");
  return id ? prisma.categoriaFinanceira.findFirst({ where: { id, empresaId }, select: { id: true, nome: true } }) : null;
}

export async function categoriasPadraoDaEmpresa(empresaId: string): Promise<Record<string, string>> {
  const linhas = await prisma.categoriaPadrao.findMany({ where: { empresaId }, select: { operacao: true, categoriaId: true } });
  if (!linhas.length) {
    const contrato = await contratoDeAntes(prisma, empresaId);
    return contrato ? { CONTRATO: contrato } : {};
  }
  return Object.fromEntries(linhas.map((l) => [l.operacao, l.categoriaId]));
}

/** Grava o que veio: categoria = liga (ou troca); null = desliga. Operação desconhecida ou categoria errada recusa tudo. */
export async function salvarCategoriasPadrao(empresaId: string, mapa: Record<string, string | null>) {
  // A primeira gravação fixa a regra de antes do contrato (a que a tela já mostrava), se não veio outra escolha
  if (!("CONTRATO" in mapa) && !(await prisma.categoriaPadrao.count({ where: { empresaId } }))) {
    const contrato = await contratoDeAntes(prisma, empresaId);
    if (contrato) mapa = { ...mapa, CONTRATO: contrato };
  }
  const ops = Object.entries(mapa);
  for (const [op] of ops) if (!operacaoPadrao(op)) throw new ErroPlano("Operação inválida. Atualize a página e tente de novo.");
  const ids = [...new Set(ops.map(([, c]) => c).filter((c): c is string => !!c))];
  const cats = ids.length ? await prisma.categoriaFinanceira.findMany({ where: { empresaId, id: { in: ids } }, select: { id: true, tipo: true, grupo: true, ativo: true, nome: true } }) : [];
  for (const [op, cid] of ops) {
    if (!cid) continue;
    const c = cats.find((x) => x.id === cid);
    const o = operacaoPadrao(op)!;
    if (!c || c.grupo) throw new ErroPlano(`${o.rotulo}: categoria inválida.`);
    if (c.tipo && c.tipo !== o.tipo) throw new ErroPlano(`${o.rotulo}: escolha uma categoria ${o.tipo === "RECEITA" ? "de receita" : "de despesa"}.`);
  }
  await prisma.$transaction(async (tx) => {
    for (const [operacao, categoriaId] of ops) {
      if (categoriaId) await tx.categoriaPadrao.upsert({ where: { empresaId_operacao: { empresaId, operacao } }, create: { empresaId, operacao, categoriaId }, update: { categoriaId } });
      else await tx.categoriaPadrao.deleteMany({ where: { empresaId, operacao } });
    }
  });
  return categoriasPadraoDaEmpresa(empresaId);
}

export const IDS_OPERACOES = OPERACOES_PADRAO.map((o) => o.id);

/* ───────────────────────── Uso (aba A classificar e script) ───────────────────────── */

const vazio = (): UsoCategoria => ({
  contasReceber: 0, contasPagar: 0, recorrenciasPagar: 0, notasCompra: 0, fornecedores: 0, despesasCampo: 0,
  contratos: 0, recorrenciasReceber: 0, padroes: 0, automacoes: 0, orcamentos: 0, compras: 0,
});

/** Onde cada categoria é usada: contas a receber, contas a pagar, recorrências, notas de compra, fornecedor e o mapa das despesas de campo */
export async function usoDasCategorias(empresaId: string, ids?: readonly string[], db: Db = prisma): Promise<Map<string, UsoCategoria>> {
  const filtro = ids ? { in: [...ids] } : { not: null };
  const [rec, pag, recor, notas, forn, cfg, rateios, rateiosPagar, contratos, recorReceber, padroes, automacoes, regrasReceber, regrasPagar, orcamentos, compras] = await Promise.all([
    db.contaReceber.groupBy({ by: ["categoriaId"], where: { empresaId, categoriaId: filtro }, _count: { _all: true } }),
    db.contaPagar.groupBy({ by: ["categoriaId"], where: { empresaId, categoriaId: filtro }, _count: { _all: true } }),
    db.contaPagarRecorrencia.groupBy({ by: ["categoriaId"], where: { empresaId, categoriaId: filtro }, _count: { _all: true } }),
    db.notaCompra.groupBy({ by: ["categoriaId"], where: { empresaId, categoriaId: filtro }, _count: { _all: true } }),
    db.fornecedor.groupBy({ by: ["categoriaPadraoId"], where: { empresaId, categoriaPadraoId: filtro }, _count: { _all: true } }),
    db.configuracao.findUnique({ where: { empresaId }, select: { despesasCampoCategorias: true } }),
    // Rateio (PR 3): a categoria de uma linha que não é a principal da conta também está em uso (a principal já
    // contou acima, pela conta)
    db.contaReceberRateio.findMany({
      where: { empresaId, ...(ids && { categoriaId: { in: [...ids] } }) }, select: { categoriaId: true, contaReceber: { select: { categoriaId: true } } },
    }),
    // O mesmo no rateio das contas a pagar (P3 do contas a pagar)
    db.contaPagarRateio.findMany({
      where: { empresaId, ...(ids && { categoriaId: { in: [...ids] } }) }, select: { categoriaId: true, contaPagar: { select: { categoriaId: true } } },
    }),
    // C-1: o faturamento do contrato, a recorrência a receber, a categoria padrão e a regra da conciliação também usam
    db.contrato.groupBy({ by: ["categoriaId"], where: { empresaId, categoriaId: filtro }, _count: { _all: true } }),
    db.contaReceberRecorrencia.groupBy({ by: ["categoriaId"], where: { empresaId, categoriaId: filtro }, _count: { _all: true } }),
    // (a operação `semUso`, fora da tela, não conta: ninguém a lê, e não haveria onde trocar para poder excluir)
    db.categoriaPadrao.groupBy({ by: ["categoriaId"], where: { empresaId, operacao: { notIn: OPERACOES_PADRAO.filter((o) => o.semUso).map((o) => o.id) }, ...(ids && { categoriaId: { in: [...ids] } }) }, _count: { _all: true } }),
    db.conciliacaoAutomacao.groupBy({ by: ["categoriaId"], where: { empresaId, categoriaId: filtro }, _count: { _all: true } }),
    // O rateio da regra que se repete é um JSON: sem contar aqui, a categoria só dele saía de vez e a próxima conta falhava
    db.contaReceberRecorrencia.findMany({ where: { empresaId, rateio: { not: Prisma.DbNull } }, select: { categoriaId: true, rateio: true } }),
    db.contaPagarRecorrencia.findMany({ where: { empresaId, rateio: { not: Prisma.DbNull } }, select: { categoriaId: true, rateio: true } }),
    db.orcamento.groupBy({ by: ["categoriaId"], where: { empresaId, categoriaId: filtro }, _count: { _all: true } }),
    db.pedidoCompraInterno.groupBy({ by: ["categoriaId"], where: { empresaId, categoriaId: filtro }, _count: { _all: true } }),
  ]);
  const uso = new Map<string, UsoCategoria>();
  const somar = (id: string | null, campo: keyof UsoCategoria, n: number) => {
    if (!id || (ids && !ids.includes(id))) return;
    const u = uso.get(id) ?? vazio();
    u[campo] += n;
    uso.set(id, u);
  };
  for (const r of rec) somar(r.categoriaId, "contasReceber", r._count._all);
  for (const r of rateios) if (r.contaReceber.categoriaId !== r.categoriaId) somar(r.categoriaId, "contasReceber", 1);
  for (const r of pag) somar(r.categoriaId, "contasPagar", r._count._all);
  for (const r of rateiosPagar) if (r.contaPagar.categoriaId !== r.categoriaId) somar(r.categoriaId, "contasPagar", 1);
  for (const r of recor) somar(r.categoriaId, "recorrenciasPagar", r._count._all);
  for (const r of notas) somar(r.categoriaId, "notasCompra", r._count._all);
  for (const r of forn) somar(r.categoriaPadraoId, "fornecedores", r._count._all);
  for (const id of Object.values(lerMapa(cfg?.despesasCampoCategorias))) somar(id ?? null, "despesasCampo", 1);
  for (const r of contratos) somar(r.categoriaId, "contratos", r._count._all);
  for (const r of recorReceber) somar(r.categoriaId, "recorrenciasReceber", r._count._all);
  for (const r of padroes) somar(r.categoriaId, "padroes", r._count._all);
  for (const r of orcamentos) somar(r.categoriaId, "orcamentos", r._count._all);
  for (const r of compras) somar(r.categoriaId, "compras", r._count._all);
  for (const r of automacoes) somar(r.categoriaId, "automacoes", r._count._all);
  for (const [regras, campo] of [[regrasReceber, "recorrenciasReceber"], [regrasPagar, "recorrenciasPagar"]] as const) {
    for (const r of regras) for (const l of linhasDaRegra(r.rateio)) if (l.categoriaId !== r.categoriaId) somar(l.categoriaId, campo, 1);
  }
  return uso;
}

export const usoVazio = vazio;
