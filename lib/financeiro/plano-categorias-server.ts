/**
 * Plano de categorias no banco (Contas a receber, PR 2). As regras puras estão em plano-categorias.ts.
 *
 * Nada aqui reescreve conta: criar o plano padrão só acrescenta grupos e categorias que faltam; classificar grava
 * tipo e grupo de categorias SEM tipo, escolhidas na tela; as categorias padrão são configuração.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { lerMapa } from "@/lib/tecnico/despesas";
import {
  chaveCategoria, CODIGO_GRUPO_VALIDO, ehTipoCategoria, MAX_CODIGO, MSG_CODIGO_GRUPO, OPERACOES_PADRAO, operacaoPadrao, PLANO_PADRAO,
  type TipoCategoria, type UsoCategoria,
} from "@/lib/financeiro/plano-categorias";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";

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
  if (!g || !g.grupo) throw new ErroPlano("Grupo inválido.");
  if (g.tipo !== tipo) throw new ErroPlano(`O grupo é ${tipo === "RECEITA" ? "de despesa" : "de receita"}. Escolha um grupo do mesmo tipo.`);
}

function conferirCodigo(d: Pick<DadosCategoria, "grupo" | "codigo">) {
  if (!d.grupo || !d.codigo) return;
  if (d.codigo.length > MAX_CODIGO || !CODIGO_GRUPO_VALIDO.test(d.codigo)) throw new ErroPlano(MSG_CODIGO_GRUPO);
}

/**
 * Nome repetido no mesmo lado e no mesmo grupo (sem caixa e sem espaço sobrando) = 409, como os centros de custo.
 * Antes o Enter repetido no formulário gravava várias "Aluguel" no mesmo grupo, em linhas separadas na DRE (caçada C-4).
 */
async function conferirNomeRepetido(db: Db, empresaId: string, d: { nome: string; tipo: string | null; grupo: boolean; grupoId: string | null }, menosId?: string) {
  const igual = await db.categoriaFinanceira.findFirst({
    where: { empresaId, tipo: d.tipo, grupo: d.grupo, ...(d.grupo ? {} : { grupoId: d.grupoId }), nome: { equals: d.nome.trim(), mode: "insensitive" }, ...(menosId ? { id: { not: menosId } } : {}) },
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
  if (!atual) throw new ErroPlano("Categoria não encontrada.", 404);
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
  if (!atual) throw new ErroPlano("Categoria não encontrada.", 404);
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
  contratos: 0, recorrenciasReceber: 0, padroes: 0, automacoes: 0,
});

/** Onde cada categoria é usada: contas a receber, contas a pagar, recorrências, notas de compra, fornecedor e o mapa das despesas de campo */
export async function usoDasCategorias(empresaId: string, ids?: readonly string[]): Promise<Map<string, UsoCategoria>> {
  const filtro = ids ? { in: [...ids] } : { not: null };
  const [rec, pag, recor, notas, forn, cfg, rateios, rateiosPagar, contratos, recorReceber, padroes, automacoes] = await Promise.all([
    prisma.contaReceber.groupBy({ by: ["categoriaId"], where: { empresaId, categoriaId: filtro }, _count: { _all: true } }),
    prisma.contaPagar.groupBy({ by: ["categoriaId"], where: { empresaId, categoriaId: filtro }, _count: { _all: true } }),
    prisma.contaPagarRecorrencia.groupBy({ by: ["categoriaId"], where: { empresaId, categoriaId: filtro }, _count: { _all: true } }),
    prisma.notaCompra.groupBy({ by: ["categoriaId"], where: { empresaId, categoriaId: filtro }, _count: { _all: true } }),
    prisma.fornecedor.groupBy({ by: ["categoriaPadraoId"], where: { empresaId, categoriaPadraoId: filtro }, _count: { _all: true } }),
    prisma.configuracao.findUnique({ where: { empresaId }, select: { despesasCampoCategorias: true } }),
    // Rateio (PR 3): a categoria de uma linha que não é a principal da conta também está em uso (a principal já
    // contou acima, pela conta)
    prisma.contaReceberRateio.findMany({
      where: { empresaId, ...(ids && { categoriaId: { in: [...ids] } }) }, select: { categoriaId: true, contaReceber: { select: { categoriaId: true } } },
    }),
    // O mesmo no rateio das contas a pagar (P3 do contas a pagar)
    prisma.contaPagarRateio.findMany({
      where: { empresaId, ...(ids && { categoriaId: { in: [...ids] } }) }, select: { categoriaId: true, contaPagar: { select: { categoriaId: true } } },
    }),
    // C-1: o faturamento do contrato, a recorrência a receber, a categoria padrão e a regra da conciliação também usam
    prisma.contrato.groupBy({ by: ["categoriaId"], where: { empresaId, categoriaId: filtro }, _count: { _all: true } }),
    prisma.contaReceberRecorrencia.groupBy({ by: ["categoriaId"], where: { empresaId, categoriaId: filtro }, _count: { _all: true } }),
    prisma.categoriaPadrao.groupBy({ by: ["categoriaId"], where: { empresaId, ...(ids && { categoriaId: { in: [...ids] } }) }, _count: { _all: true } }),
    prisma.conciliacaoAutomacao.groupBy({ by: ["categoriaId"], where: { empresaId, categoriaId: filtro }, _count: { _all: true } }),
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
  for (const r of automacoes) somar(r.categoriaId, "automacoes", r._count._all);
  return uso;
}

export const usoVazio = vazio;
