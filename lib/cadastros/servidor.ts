import { prisma } from "@/lib/prisma";
import type { Impacto } from "@/lib/inativacao-server";
import {
  CADASTROS, camposSemPermissao, camposValidacao, mapaOrdemCadastro, mensagemValidacao, whereCadastro, type DefCadastro, type EntidadeCadastro, type FaixaCadastro, type FiltroAtivo,
} from "@/lib/cadastros/registro";
import { janela, lerOrdem, lerPaginacao, ordemPrisma, paginaValida, ranquearSugestoes, type ParamsUrl, type Sugestao } from "@/lib/listagem";
import { REGRAS, type Ator, type Registro } from "@/lib/cadastros/especificos";
import { pode, rotuloPermissao } from "@/lib/permissoes";
import { AVISO_SEM_USO } from "@/lib/cadastros/impacto-textos";
import { criarUmPorVez, ErroNomeRepetido, erroNomeRepetido } from "@/lib/cadastros/nome-repetido";
import { motivoParaExcluir } from "@/lib/cadastros/texto-excluir";
import { vinculosDoRegistro } from "@/lib/cadastros/vinculos";
import { idsSemAcento } from "@/lib/busca-sem-acento";
import { registrarPrecos, registrarTrilha } from "@/lib/auditoria/trilha-server";
import { acaoDeExcluir, grupoDoCadastro, mudancasDoCadastro, oCadastro, separarPreco } from "@/lib/auditoria/cadastro";
import { precosDaTabela } from "@/lib/auditoria/trilha";
import { ordenarPorCodigo } from "@/lib/financeiro/centros-custo";

/**
 * Cadastros padronizados — lado do servidor (Prisma). Toda operação recebe o empresaId da SESSÃO;
 * id de outra empresa = não encontrado. Permissão é conferida por quem chama (rotas.ts).
 */

type Delegate = {
  findMany: (a: object) => Promise<Record<string, unknown>[]>;
  findFirst: (a: object) => Promise<Record<string, unknown> | null>;
  count: (a: object) => Promise<number>;
  create: (a: object) => Promise<Record<string, unknown>>;
  update: (a: object) => Promise<Record<string, unknown>>;
  /** Só os cadastros `excluivel` (excluirCadastro) */
  delete: (a: object) => Promise<Record<string, unknown>>;
};
export const tabela = (def: DefCadastro, db: object = prisma) => (db as unknown as Record<string, Delegate>)[def.modelo];

/** Campo com permissão própria (ex.: dados fiscais da NFS-e = Financeiro › Fiscal) mudado sem ela = 403. */
function bloqueioDeCampo(def: DefCadastro, ator: Ator, dados: Record<string, unknown>, existente?: Record<string, unknown>) {
  const campos = camposSemPermissao(def, (m, a) => pode(ator.permissoes, m, a, ator.role), dados, existente);
  if (!campos.length) return null;
  const exige = [...new Set(campos.map((c) => rotuloPermissao(c.permissao!)))].join(", ");
  return { ok: false as const, status: 403, erro: `Sem permissão para alterar: ${campos.map((c) => c.label).join(", ")}. Exige a permissão ${exige}.` };
}

/** `campos` (ERRO NO CAMPO): o erro de cada campo do formulário; `erro` continua sendo a frase de sempre */
export type ResultadoGravacao = { ok: true; item: Record<string, unknown> } | { ok: false; status: number; erro: string; campos?: Record<string, string> };

/** Tira as colunas ocultas (ex.: hash da senha) de QUALQUER resposta. */
export function limpar<T extends Record<string, unknown> | null>(def: DefCadastro, item: T): T {
  if (!item || !def.ocultos?.length) return item;
  const copia: Record<string, unknown> = { ...item };
  for (const k of def.ocultos) delete copia[k];
  return copia as T;
}

/** O where da lista com a pesquisa também sem acento: "manutencao" acha "Manutenção" (whereCadastro continua puro) */
async function whereLista(def: DefCadastro, empresaId: string, f: FiltroLista) {
  const where = whereCadastro(def, empresaId, f);
  if (!("OR" in where) || !where.OR) return where;
  const ids = await idsSemAcento(def.modelo, def.busca, empresaId, f.q);
  return ids.length ? { ...where, OR: [...where.OR, { id: { in: ids } }] } : where;
}

/**
 * As variações ficam embaixo do produto principal (`agrupar` no registro): sem pesquisa nem filtro, a lista traz só o
 * principal. A variação em situação diferente da dele (inativa de um produto ativo) continua como linha própria.
 */
function whereAgrupado(def: DefCadastro, f: FiltroLista) {
  const g = def.agrupar;
  if (!g || f.q?.trim() || Object.values(f.filtros ?? {}).some((v) => v?.trim())) return null;
  return { OR: [{ [g.campo]: null }, { ativo: true, [g.pai]: { ativo: false } }, { ativo: false, [g.pai]: { ativo: true } }] };
}
/** O where da tela: a pesquisa e os filtros, com os registros agrupados (ou só os de um principal, `filhosDe`) */
async function whereTela(def: DefCadastro, empresaId: string, f: FiltroLista, filhosDe?: string) {
  const where = await whereLista(def, empresaId, f);
  const extra = def.agrupar && filhosDe ? { [def.agrupar.campo]: filhosDe } : whereAgrupado(def, f);
  return extra ? { AND: [where, extra] } : where;
}

/** Nome repetido (409 no campo) e, por garantia, o índice único do banco: nunca erro 500 */
const recusaNome = (erro: string): ResultadoGravacao => ({ ok: false, status: 409, erro, campos: { nome: erro } });
async function semRepetir(def: DefCadastro, gravar: () => Promise<ResultadoGravacao>): Promise<ResultadoGravacao> {
  try { return await gravar(); } catch (e) {
    if (e instanceof ErroNomeRepetido) return recusaNome(e.message);
    if ((e as { code?: string })?.code === "P2002") return recusaNome(`Já existe ${def.feminino ? "uma" : "um"} ${def.singular} com esses dados.`);
    throw e;
  }
}

export type FiltroLista = { ativo: FiltroAtivo; q?: string | null; filtros?: Record<string, string | null | undefined> };

export async function listarCadastro(def: DefCadastro, empresaId: string, f: FiltroLista, comCalculados = false) {
  await REGRAS[def.entidade]?.antesDeListar?.(empresaId);
  const itens = await tabela(def).findMany({
    where: await whereLista(def, empresaId, f), orderBy: def.ordem ?? { nome: "asc" }, ...(def.incluir && { include: def.incluir }),
  });
  // O que se calcula por registro (ex.: custo médio do produto) só vem quando pedido: os seletores não usam
  const enriquecer = comCalculados && itens.length ? REGRAS[def.entidade]?.enriquecer : undefined;
  const naOrdem = def.porCodigo ? ordenarPorCodigo(itens) : itens;
  return (enriquecer ? await enriquecer(naOrdem as Registro[], empresaId) : naOrdem).map((i) => limpar(def, i));
}

export interface PaginaCadastro {
  itens: Record<string, unknown>[];
  total: number;
  pagina: number;
  porPagina: number;
  /** Quantos em cada aba, com a busca atual (os números das abas Ativos / Inativos / Todos) */
  contagens: Record<string, number>;
}

/**
 * Lista PAGINADA no servidor (?pagina=&por=&ordem=&dir=), com o total e as contagens das abas.
 * Ordenação só pelas colunas ordenáveis do registro; página além do fim volta para a última.
 */
export async function listarCadastroPaginado(def: DefCadastro, empresaId: string, f: FiltroLista, sp: ParamsUrl): Promise<PaginaCadastro> {
  await REGRAS[def.entidade]?.antesDeListar?.(empresaId);
  const t = tabela(def);
  const comBusca = await whereTela(def, empresaId, { ...f, ativo: "todos" }, sp.filhosDe ? String(sp.filhosDe) : undefined);
  const faixas = def.faixas;
  if (faixas) return listarPorFaixa(def, empresaId, comBusca, sp);
  const [ativos, inativos] = await Promise.all([t.count({ where: { ...comBusca, ativo: true } }), t.count({ where: { ...comBusca, ativo: false } })]);
  const total = f.ativo === "sim" ? ativos : f.ativo === "nao" ? inativos : ativos + inativos;
  const { pagina: pedida, porPagina } = lerPaginacao(sp);
  const pagina = paginaValida(pedida, porPagina, total);
  const mapa = mapaOrdemCadastro(def);
  const where = f.ativo === "todos" ? comBusca : { ...comBusca, ativo: f.ativo === "sim" }, ordem = lerOrdem(sp, mapa);
  const itens = total === 0 ? [] : def.porCodigo && (!ordem.campo || ordem.campo === "codigo") ? await paginaPorCodigo(def, where, ordem.dir, janela(pagina, porPagina)) : await t.findMany({
    where, orderBy: ordemPrisma(ordem, mapa, def.ordem ?? { nome: "asc" }),
    ...janela(pagina, porPagina), ...(def.incluir && { include: def.incluir }),
  });
  const enriquecer = REGRAS[def.entidade]?.enriquecer;
  const prontos = enriquecer && itens.length ? await enriquecer(itens as Registro[], empresaId) : itens;
  return { itens: prontos.map((i) => limpar(def, i)), total, pagina, porPagina, contagens: { ativos, inativos, todos: ativos + inativos } };
}

/**
 * A página na ordem numérica do código, que o banco não sabe fazer (para ele, 10.01 vem antes de 2.02): lê só o id e o
 * código de todos, ordena e busca os da página. Os sem código ficam no fim, pelo nome, também do maior para o menor.
 */
async function paginaPorCodigo(def: DefCadastro, where: object, dir: "asc" | "desc", { skip, take }: { skip: number; take: number }) {
  const t = tabela(def);
  const todos = ordenarPorCodigo(await t.findMany({ where, select: { id: true, codigo: true }, orderBy: [{ nome: "asc" }, { id: "asc" }] }));
  const com = todos.filter((x) => x.codigo), sem = todos.filter((x) => !x.codigo);
  const ids = [...(dir === "desc" ? com.reverse() : com), ...sem].slice(skip, skip + take).map((x) => String(x.id));
  const porId = new Map((await t.findMany({ where: { id: { in: ids } }, ...(def.incluir && { include: def.incluir }) })).map((x) => [String(x.id), x]));
  return ids.map((id) => porId.get(id)).filter((x) => !!x) as Record<string, unknown>[];
}

const whereFaixa = (base: object, fx: FaixaCadastro) => ({ AND: [base, fx.where?.() ?? {}], ...(fx.ativo !== "todos" && { ativo: fx.ativo === "sim" }) });

/** A lista com faixas próprias (?aba=): a página da faixa pedida e quantos há em cada uma, com a busca e os filtros */
async function listarPorFaixa(def: DefCadastro, empresaId: string, base: object, sp: ParamsUrl): Promise<PaginaCadastro> {
  const t = tabela(def);
  const faixas = def.faixas!;
  const escolhida = faixas.find((x) => x.id === String(sp.aba ?? "")) ?? faixas[0];
  const totais = await Promise.all(faixas.map((x) => t.count({ where: whereFaixa(base, x) })));
  const contagens = Object.fromEntries(faixas.map((x, i) => [x.id, totais[i]]));
  const total = contagens[escolhida.id];
  const { pagina: pedida, porPagina } = lerPaginacao(sp);
  const pagina = paginaValida(pedida, porPagina, total);
  const mapa = mapaOrdemCadastro(def);
  const itens = total === 0 ? [] : await t.findMany({
    where: whereFaixa(base, escolhida), orderBy: ordemPrisma(lerOrdem(sp, mapa), mapa, def.ordem ?? { nome: "asc" }), ...janela(pagina, porPagina), ...(def.incluir && { include: def.incluir }),
  });
  const enriquecer = REGRAS[def.entidade]?.enriquecer;
  const prontos = enriquecer && itens.length ? await enriquecer(itens as Registro[], empresaId) : itens;
  return { itens: prontos.map((i) => limpar(def, i)), total, pagina, porPagina, contagens };
}

/** Sugestões da busca: as ~5 que mais combinam (só id, nome e o detalhe; nada além do que a lista mostra). */
export async function sugestoesCadastro(def: DefCadastro, empresaId: string, f: FiltroLista): Promise<Sugestao[]> {
  const q = f.q?.trim();
  if (!q) return [];
  const det = def.detalheSugestao;
  const rs = await tabela(def).findMany({
    where: await whereLista(def, empresaId, f), select: { id: true, nome: true, ...(det && { [det]: true }) }, orderBy: [{ nome: "asc" }, { id: "asc" }], take: 2000,
  });
  return ranquearSugestoes(rs.map((r) => ({ id: String(r.id), rotulo: String(r.nome), detalhe: det && r[det] != null ? String(r[det]) : null })), q);
}

/** Registro BRUTO (com colunas ocultas) — só para uso interno, nunca para resposta. */
export function obterBruto(def: DefCadastro, empresaId: string, id: string) {
  const include = def.incluir || def.incluirItem ? { ...def.incluir, ...def.incluirItem } : undefined;
  return tabela(def).findFirst({ where: { id, empresaId }, ...(include && { include }) });
}

export async function obterCadastro(def: DefCadastro, empresaId: string, id: string) {
  return limpar(def, await obterBruto(def, empresaId, id));
}

/** Cria (sempre ativo, sempre na empresa da sessão). Campo desconhecido no corpo = 400. */
export async function criarCadastro(def: DefCadastro, ator: Ator, corpo: unknown): Promise<ResultadoGravacao> {
  const parsed = def.schemaCriar.safeParse(corpo ?? {});
  if (!parsed.success) return { ok: false, status: 400, erro: mensagemValidacao(parsed.error, def), campos: camposValidacao(parsed.error, def) };
  const bloqueio = bloqueioDeCampo(def, ator, parsed.data as Record<string, unknown>);
  if (bloqueio) return bloqueio;
  const repetido = await erroNomeRepetido(def, ator.empresaId, parsed.data as Record<string, unknown>);
  if (repetido) return recusaNome(repetido);
  const especifico = REGRAS[def.entidade]?.criar;
  const r = await semRepetir(def, async () => (especifico
    ? especifico(parsed.data as Record<string, unknown>, ator)
    : { ok: true, item: await criarUmPorVez(def.entidade, ator.empresaId, (tx) => erroNomeRepetido(def, ator.empresaId, parsed.data as Record<string, unknown>, undefined, tx),
      (tx) => tabela(def, tx).create({ data: { ...(parsed.data as object), empresaId: ator.empresaId, ativo: true } })) }));
  if (!r.ok) return r;
  const criado = (await obterBruto(def, ator.empresaId, String(r.item.id))) ?? r.item;
  await naTrilha(def, ator, `Criou ${oCadastro(def)}`, criado, mudancasDoCadastro(def, {}, criado).map((m) => m.replace(": — → ", ": ")));
  await precosNaTrilha(def, ator, {}, criado);
  return { ok: true, item: limpar(def, r.item) };
}

/** Quem criou, mudou ou excluiu o cadastro, com o antes e o depois (lib/auditoria/trilha) */
async function naTrilha(def: DefCadastro, ator: Pick<Ator, "id" | "empresaId">, acao: string, registro: Record<string, unknown>, mudancas: string[]) {
  const quem = { empresaId: ator.empresaId, usuarioId: ator.id };
  const { preco, resto } = separarPreco(def.entidade, mudancas);
  if (preco.length) await registrarPrecos({ ...quem, acao: acao.startsWith("Criou") ? acao : "Alterou o preço", itens: [{ itemId: String(registro.id), mudancas: preco }] });
  // Criar sempre fica no histórico do cadastro; na edição, só se mudou algo além do preço
  if (resto.length || !preco.length || acao.startsWith("Criou")) await registrarTrilha({ ...quem, grupo: grupoDoCadastro(def.entidade), acao, nome: String(registro.nome ?? ""), mudancas: resto });
}

/** A tabela de preços: o preço de cada item vai para a ficha do produto ou serviço */
async function precosNaTrilha(def: DefCadastro, ator: Pick<Ator, "id" | "empresaId">, antes: Record<string, unknown>, depois: Record<string, unknown>) {
  if (def.entidade !== "tabelas-preco") return;
  await registrarPrecos({
    empresaId: ator.empresaId, usuarioId: ator.id, acao: "Alterou o preço na tabela", nome: String(depois.nome ?? antes.nome ?? ""),
    itens: precosDaTabela(antes.itens, depois.itens).map((p) => ({ itemId: p.id, mudancas: [p.mudanca] })),
  });
}

/** Edição PARCIAL: só os campos enviados mudam (nunca zera o que não veio). Campo desconhecido = 400. */
export async function editarCadastro(def: DefCadastro, ator: Ator, id: string, corpo: unknown): Promise<ResultadoGravacao> {
  const existente = await obterBruto(def, ator.empresaId, id);
  if (!existente) return { ok: false, status: 404, erro: `${def.singular[0].toUpperCase()}${def.singular.slice(1)} não encontrad${def.feminino ? "a" : "o"}.` };
  const parsed = def.schemaEditar.safeParse(corpo ?? {});
  if (!parsed.success) return { ok: false, status: 400, erro: mensagemValidacao(parsed.error, def), campos: camposValidacao(parsed.error, def) };
  const data = Object.fromEntries(Object.entries(parsed.data as object).filter(([, v]) => v !== undefined));
  if (!Object.keys(data).length) return { ok: true, item: limpar(def, existente) };
  const bloqueio = bloqueioDeCampo(def, ator, data, existente);
  if (bloqueio) return bloqueio;
  const repetido = await erroNomeRepetido(def, ator.empresaId, data, existente);
  if (repetido) return recusaNome(repetido);
  const impede = await REGRAS[def.entidade]?.bloqueioEditar?.(existente as Registro, data);
  if (impede) return { ok: false, status: 409, erro: impede };
  const especifico = REGRAS[def.entidade]?.editar;
  const r = await semRepetir(def, async () => (especifico
    ? especifico(existente as Registro, data, ator)
    : { ok: true, item: await tabela(def).update({ where: { id }, data }) }));
  if (!r.ok) return r;
  const depois = (await obterBruto(def, ator.empresaId, id)) ?? r.item;
  const mudancas = mudancasDoCadastro(def, existente, depois, Object.keys(data));
  if (mudancas.length) await naTrilha(def, ator, `Alterou ${oCadastro(def)}`, existente, mudancas);
  await precosNaTrilha(def, ator, existente, depois);
  return { ok: true, item: limpar(def, r.item) };
}

/* ───────── Impacto: quantos registros usam (para o diálogo de inativar) ───────── */
export interface Uso { rotulo: string; total: number }
/** `vinculos` (cadastros `excluivel`): tudo o que aponta para o registro, até o histórico; vazio = dá para excluir */
export type ImpactoCadastro = Impacto & { usos: Uso[]; vinculos?: Uso[]; /** O que impede só o Excluir (o Inativar segue liberado) */ bloqueioExcluir?: string | null };

const pl = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
function juntar(partes: string[]) {
  return partes.length <= 1 ? partes.join("") : `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}`;
}

async function contarUsos(entidade: EntidadeCadastro, id: string, empresaId: string): Promise<Uso[]> {
  switch (entidade) {
    case "produtos": {
      const [orc, os, med, ped, tab, kits, serv] = await Promise.all([
        prisma.orcamento.count({ where: { empresaId, produtos: { some: { produtoId: id } } } }),
        // A OS usa o produto como item, como material separado ou como material aplicado em campo
        prisma.ordemServico.count({ where: { empresaId, OR: [{ itensOrcamento: { some: { produtoId: id } } }, { materiais: { some: { produtoId: id } } }, { materiaisCampo: { some: { produtoId: id } } }] } }),
        prisma.medicao.count({ where: { empresaId, itens: { some: { produtoId: id } } } }),
        prisma.pedidoCompraInterno.count({ where: { empresaId, itens: { some: { produtoId: id } } } }),
        prisma.tabelaPreco.count({ where: { empresaId, itens: { some: { produtoId: id } } } }),
        // E3.2: kits e composições de serviço que usam o produto (continuam valendo; a tela avisa "inativo")
        prisma.kitMaterial.count({ where: { empresaId, itens: { some: { produtoId: id } } } }),
        prisma.servico.count({ where: { empresaId, materiais: { some: { OR: [{ produtoId: id }, { kit: { produtoId: id } }] } } } }),
      ]);
      return [
        { rotulo: pl(orc, "orçamento", "orçamentos"), total: orc }, { rotulo: pl(os, "OS", "OS"), total: os }, { rotulo: pl(med, "fatura", "faturas"), total: med },
        { rotulo: pl(ped, "pedido de compra", "pedidos de compra"), total: ped }, { rotulo: pl(tab, "tabela de preço", "tabelas de preço"), total: tab },
        { rotulo: pl(kits, "kit de produtos", "kits de produtos"), total: kits }, { rotulo: pl(serv, "serviço (materiais padrão)", "serviços (materiais padrão)"), total: serv },
      ];
    }
    case "servicos": {
      // Contrato: o serviço padrão ou os itens (servicosNFSeIds deixou de ser usado: não conta)
      const [orc, os, contr, med, tab] = await Promise.all([
        prisma.orcamento.count({ where: { empresaId, servicos: { some: { servicoId: id } } } }),
        prisma.ordemServico.count({ where: { empresaId, itensOrcamento: { some: { servicoId: id } } } }),
        prisma.contrato.count({ where: { empresaId, OR: [{ servicoId: id }, { itens: { some: { servicoId: id } } }] } }),
        prisma.medicao.count({ where: { empresaId, itens: { some: { servicoId: id } } } }),
        prisma.tabelaPreco.count({ where: { empresaId, itens: { some: { servicoId: id } } } }),
      ]);
      return [
        { rotulo: pl(orc, "orçamento", "orçamentos"), total: orc }, { rotulo: pl(os, "OS", "OS"), total: os }, { rotulo: pl(contr, "contrato", "contratos"), total: contr },
        { rotulo: pl(med, "fatura", "faturas"), total: med },
        { rotulo: pl(tab, "tabela de preço", "tabelas de preço"), total: tab },
      ];
    }
    case "cargos": {
      const n = await prisma.tecnico.count({ where: { empresaId, cargoId: id, ativo: true } });
      return [{ rotulo: pl(n, "colaborador ativo", "colaboradores ativos"), total: n }];
    }
    case "categorias-financeiras": {
      // As contas apontam para a categoria pelo ID (renomear não muda a contagem)
      const [rec, contr, pag] = await Promise.all([
        prisma.contaReceber.count({ where: { empresaId, OR: [{ categoriaId: id }, { rateios: { some: { categoriaId: id } } }] } }),
        prisma.contrato.count({ where: { empresaId, categoriaId: id } }),
        // Rateio (P3 do contas a pagar): a conta que usa a categoria numa linha do rateio também conta
        prisma.contaPagar.count({ where: { empresaId, OR: [{ categoriaId: id }, { rateios: { some: { categoriaId: id } } }] } }),
      ]);
      return [
        { rotulo: pl(rec, "conta a receber", "contas a receber"), total: rec }, { rotulo: pl(pag, "conta a pagar", "contas a pagar"), total: pag },
        { rotulo: pl(contr, "contrato", "contratos"), total: contr },
      ];
    }
    case "centros-custo": {
      // Excluir de vez só sem nenhum vínculo: contas, rateios, repetições, contratos, fornecedores, notas e regras da conciliação
      const c = await prisma.centroCusto.findFirst({
        where: { id, empresaId },
        select: { _count: { select: {
          contasPagar: true, contasReceber: true, rateiosPagar: true, rateiosReceber: true, recorrenciasPagar: true,
          recorrenciasReceber: true, contratos: true, fornecedoresPadrao: true, notasCompra: true, conciliacaoAutomacoes: true, produtos: true, servicos: true,
          orcamentos: true, pedidosCompra: true,
        } } },
      });
      const n = c?._count;
      if (!n) return [];
      return [
        { rotulo: pl(n.contasPagar + n.rateiosPagar, "conta a pagar", "contas a pagar"), total: n.contasPagar + n.rateiosPagar },
        { rotulo: pl(n.contasReceber + n.rateiosReceber, "conta a receber", "contas a receber"), total: n.contasReceber + n.rateiosReceber },
        { rotulo: pl(n.recorrenciasPagar + n.recorrenciasReceber, "repetição de lançamento", "repetições de lançamento"), total: n.recorrenciasPagar + n.recorrenciasReceber },
        { rotulo: pl(n.contratos, "contrato", "contratos"), total: n.contratos },
        { rotulo: pl(n.orcamentos, "orçamento", "orçamentos"), total: n.orcamentos },
        { rotulo: pl(n.pedidosCompra, "pedido de compra", "pedidos de compra"), total: n.pedidosCompra },
        { rotulo: pl(n.fornecedoresPadrao, "fornecedor (centro padrão)", "fornecedores (centro padrão)"), total: n.fornecedoresPadrao },
        { rotulo: pl(n.notasCompra, "nota de compra", "notas de compra"), total: n.notasCompra },
        { rotulo: pl(n.conciliacaoAutomacoes, "regra da conciliação", "regras da conciliação"), total: n.conciliacaoAutomacoes },
        { rotulo: pl(n.produtos, "produto", "produtos"), total: n.produtos },
        { rotulo: pl(n.servicos, "serviço", "serviços"), total: n.servicos },
      ];
    }
    case "tipos-os": {
      const [ativ, contr, locais, forms, pmoc, colab, obras] = await Promise.all([
        prisma.atividadeOs.count({ where: { empresaId, tipoOsId: id } }),
        prisma.contrato.count({ where: { empresaId, tipoOsRecorrenciaId: id } }),
        prisma.contratoRecorrenciaLocal.count({ where: { empresaId, tipoOsId: id } }),
        // CF-02: o formulário vale pelo vínculo (tipo de equipamento × tipo de OS), não pelo antigo "Tipo de OS vinculado"
        prisma.formularioTemplate.count({ where: { empresaId, ativo: true, formTypeMappings: { some: { empresaId, tipoOsId: id } } } }),
        prisma.pmocCronograma.count({ where: { tipoOsId: id, pmoc: { empresaId } } }),
        prisma.tecnico.count({ where: { empresaId, ativo: true, competencias: { some: { id } } } }),
        prisma.projeto.count({ where: { empresaId, etapas: { some: { tipoOsId: id } } } }),
      ]);
      const recorrencias = contr + locais;
      return [
        { rotulo: pl(ativ, "atividade de OS", "atividades de OS"), total: ativ }, { rotulo: pl(recorrencias, "recorrência de contrato", "recorrências de contrato"), total: recorrencias },
        { rotulo: pl(forms, "formulário", "formulários"), total: forms }, { rotulo: pl(pmoc, "cronograma de PMOC", "cronogramas de PMOC"), total: pmoc },
        { rotulo: pl(colab, "colaborador com a competência", "colaboradores com a competência"), total: colab },
        { rotulo: pl(obras, "obra", "obras"), total: obras },
      ];
    }
    // OS igual ao Field (parte 12): o marcador marcado em OS e a classificação escolhida em atividades
    case "os-marcadores": {
      const where = { empresaId, marcadorId: id };
      const [os, orcs, clientes, fornecedores] = await Promise.all([
        prisma.osMarcadorVinculo.count({ where }), prisma.orcamentoMarcadorVinculo.count({ where }), prisma.clienteMarcadorVinculo.count({ where }),
        // Quem já virou cliente conta uma vez só (pelos marcadores do cliente)
        prisma.fornecedorMarcadorVinculo.count({ where: { ...where, fornecedor: { clienteId: null } } }),
      ]);
      return [
        { rotulo: pl(os, "OS", "OS"), total: os }, { rotulo: pl(orcs, "orçamento", "orçamentos"), total: orcs },
        { rotulo: pl(clientes, "cliente", "clientes"), total: clientes }, { rotulo: pl(fornecedores, "fornecedor", "fornecedores"), total: fornecedores },
      ];
    }
    // NF-e de produto (PR1): as regras fiscais que valem só nesta natureza
    case "naturezas-operacao": {
      const n = await prisma.regraFiscalProduto.count({ where: { empresaId, naturezaId: id, ativo: true } });
      return [{ rotulo: pl(n, "regra fiscal ativa", "regras fiscais ativas"), total: n }];
    }
    case "classificacoes-atividade": {
      const ativ = await prisma.atividadeOs.count({ where: { empresaId, classificacaoId: id } });
      return [{ rotulo: pl(ativ, "atividade de OS", "atividades de OS"), total: ativ }];
    }
    default:
      return [];
  }
}

/**
 * EXCLUIR de vez (só os cadastros `excluivel`): só quando nada usa, nem no histórico (vinculosDoRegistro lê todas as
 * chaves do schema). Em uso, recusa com onde está em uso (o caminho é inativar, que nunca apaga). O que não se pode
 * inativar (perfil padrão, modelo padrão) também não se exclui. Fora da empresa ou inexistente: 404.
 */
export async function excluirCadastro(entidade: EntidadeCadastro, id: string, empresaId: string, ator?: Pick<Ator, "id" | "empresaId" | "role" | "permissoes">): Promise<{ ok: true } | { ok: false; status: number; erro: string }> {
  const def = CADASTROS[entidade];
  if (!def.excluivel) return { ok: false, status: 405, erro: `${def.plural[0].toUpperCase()}${def.plural.slice(1)} não se excluem: inative.` };
  const r = await obterBruto(def, empresaId, id);
  if (!r) return { ok: false, status: 404, erro: "Registro não encontrado. Atualize a página." };
  const bloqueio = ator ? await REGRAS[entidade]?.bloqueioAtivo?.(r as Registro, false, ator) : null;
  if (bloqueio) return { ok: false, status: 409, erro: motivoParaExcluir(bloqueio) };
  const soExcluir = REGRAS[entidade]?.bloqueioExcluir?.(r as Registro);
  if (soExcluir) return { ok: false, status: 409, erro: soExcluir };
  const usos = await usosParaExcluir(entidade, r as Registro, empresaId);
  const o = def.feminino ? "a" : "o";
  if (usos.length) return { ok: false, status: 409, erro: `Em uso: ${juntar(usos.map((u) => u.rotulo))}. Para tirar ${o} ${def.singular} das novas escolhas, inative.` };
  const excluir = REGRAS[entidade]?.excluir;
  if (excluir) await excluir(r as Registro); else await tabela(def).delete({ where: { id } });
  await registrarTrilha({ empresaId, usuarioId: ator?.id, grupo: grupoDoCadastro(entidade), acao: acaoDeExcluir(def), nome: String(r.nome ?? "") });
  return { ok: true };
}

/** Os usos que o cadastro já sabe contar, com o nome de sempre; sem nenhum, a conferência de todas as chaves do schema */
async function usosParaExcluir(entidade: EntidadeCadastro, registro: Registro, empresaId: string): Promise<Uso[]> {
  const conhecidos = (await contarUsos(entidade, registro.id, empresaId)).filter((u) => u.total > 0);
  if (conhecidos.length) return conhecidos;
  // O que o próprio cadastro sabe contar no impacto (conta, kit, centro) tem o nome mais claro
  const doImpacto = REGRAS[entidade]?.impacto ? (await REGRAS[entidade]!.impacto!(registro, empresaId)).usos.filter((u) => u.total > 0 && !u.doProprio) : [];
  if (doImpacto.length) return doImpacto;
  const vinculos = await vinculosDoRegistro(CADASTROS[entidade].modelo, registro.id);
  return vinculos.length ? vinculos : (await REGRAS[entidade]?.usosDoPar?.(registro)) ?? [];
}

/**
 * Impacto antes de inativar: usos + avisos + o que BLOQUEIA (mesma trava da rota e da ação em massa;
 * o modal mostra e desabilita o botão). `ator` = quem vai inativar (travas que dependem dele).
 */
export async function impactoCadastro(entidade: EntidadeCadastro, id: string, empresaId: string, ator?: Pick<Ator, "id" | "empresaId" | "role" | "permissoes">): Promise<ImpactoCadastro | null> {
  const def = CADASTROS[entidade];
  const r = await obterBruto(def, empresaId, id);
  if (!r) return null;
  const regras = REGRAS[entidade];
  const bloqueioExcluir = def.excluivel ? regras?.bloqueioExcluir?.(r as Registro) ?? null : null;
  const vinculos = bloqueioExcluir ? { bloqueioExcluir } : def.excluivel ? { vinculos: await usosParaExcluir(entidade, r as Registro, empresaId) } : {};
  const bloqueio = ator && regras?.bloqueioAtivo ? await regras.bloqueioAtivo(r as Registro, false, ator) : null;
  if (regras?.impacto) {
    const e = await regras.impacto(r as Registro, empresaId);
    return { bloqueio, avisos: e.avisos.length ? e.avisos : [AVISO_SEM_USO], usos: e.usos.filter((u) => u.total > 0).map(({ rotulo, total }) => ({ rotulo, total })), ...vinculos };
  }
  // Sem nenhum uso conhecido, a conferência de todas as chaves do schema: "Não está em uso" só quando nada usa mesmo
  // Tipo de OS fica com a contagem dele: o antigo "Tipo de OS vinculado" do formulário não decide mais nada (CF-02)
  const usos = entidade === "tipos-os" ? (await contarUsos(entidade, id, empresaId)).filter((u) => u.total > 0) : await usosParaExcluir(entidade, r as Registro, empresaId);
  const o = def.feminino ? "a" : "o";
  const avisos = usos.length
    ? [
      `Em uso: ${juntar(usos.map((u) => u.rotulo))}.`,
      `Nada é apagado: esses registros seguem com ${o} ${def.singular} (como “inativ${o}”); só sai das novas escolhas.`,
    ]
    : [AVISO_SEM_USO];
  return { bloqueio, avisos, usos, ...vinculos };
}

/* ───────── Ações em massa (seleção, rótulos, "todos do filtro", exportação) ───────── */
export async function rotulosCadastro(entidade: EntidadeCadastro, ids: string[], empresaId: string): Promise<[string, string][]> {
  const rs = await tabela(CADASTROS[entidade]).findMany({ where: { id: { in: ids }, empresaId }, select: { id: true, nome: true } });
  return rs.map((r) => [String(r.id), String(r.nome)]);
}

/** O filtro vem da URL da tela (?aba=ativos|inativos|todos&q=…): mesmo where da lista. */
export async function idsCadastro(entidade: EntidadeCadastro, sp: Record<string, string>, empresaId: string, max: number) {
  const def = CADASTROS[entidade];
  const faixa = def.faixas && (def.faixas.find((x) => x.id === sp.aba) ?? def.faixas[0]);
  const ativo: FiltroAtivo = faixa ? "todos" : sp.aba === "inativos" ? "nao" : sp.aba === "todos" ? "todos" : "sim";
  const base = await whereTela(def, empresaId, { ativo, q: sp.q, filtros: Object.fromEntries((def.filtros ?? []).map((fl) => [fl.param, sp[fl.param]])) });
  const where = faixa ? whereFaixa(base, faixa) : base;
  const [linhas, total] = await Promise.all([
    tabela(def).findMany({ where, select: { id: true }, orderBy: { nome: "asc" }, take: max + 1 }),
    tabela(def).count({ where }),
  ]);
  return { ids: linhas.slice(0, max).map((l) => String(l.id)), total };
}

const IMPORTAVEIS: ReadonlySet<EntidadeCadastro> = new Set<EntidadeCadastro>(["produtos", "servicos"]);
export async function linhasCadastro(entidade: EntidadeCadastro, ids: string[], empresaId: string): Promise<string[][]> {
  const def = CADASTROS[entidade];
  const rs = await tabela(def).findMany({ where: { id: { in: ids }, empresaId }, orderBy: { nome: "asc" }, ...(def.incluir && { include: def.incluir }) });
  // Campo estruturado (ex.: materiais padrão do serviço) não cabe numa célula: fica fora da planilha
  const campos = def.campos.filter((c) => c.tipo !== "estruturado");
  const fmt = (v: unknown) => (v == null ? "" : typeof v === "object" ? String(Number(v)).replace(".", ",") : String(v));
  // "Material — Consumo do serviço (…)": a planilha leva o nome da opção, sem a explicação da tela
  const semExplicacao = (rotulo?: string) => rotulo?.split(" — ")[0];
  // Como na tela: o rótulo da opção (Material, não MATERIAL) e Sim/Não (não true/false)
  const texto = (c: (typeof campos)[number], v: unknown) =>
    c.tipo === "booleano" ? (v ? "Sim" : "Não") : c.tipo === "data" ? (v instanceof Date ? v.toISOString().slice(0, 10).split("-").reverse().join("/") : "") : c.tipo === "select" && v != null ? semExplicacao(c.opcoes?.find((o) => o.value === String(v))?.label) ?? fmt(v) : fmt(v);
  // Campo de vínculo (tipo "cadastro"): sai o NOME do registro ligado, não o id (vazio = o texto do vazio, ex.: "Todos os clientes")
  const valor = (c: (typeof campos)[number], r: Record<string, unknown>) =>
    c.tipo === "cadastro" && c.relacao ? String((r[c.relacao] as { nome?: string } | null)?.nome ?? c.vazio ?? "") : texto(c, r[c.key]);
  // Produto e serviço voltam por Importar planilha: o id diz qual é o registro, e reenviar atualiza em vez de duplicar
  const comId = IMPORTAVEIS.has(entidade);
  return [
    [...campos.map((c) => c.label), "Situação", ...(comId ? ["id_sistema"] : [])],
    ...rs.map((r) => [...campos.map((c) => valor(c, r)), r.ativo ? "Ativo" : "Inativo", ...(comId ? [String(r.id)] : [])]),
  ];
}
