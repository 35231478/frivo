/**
 * PROJETOS / OBRAS (O-2, PR B) — o custo da obra no servidor: quem vê (Projetos › Ver custo e margem), a média do custo
 * por dia de cada função (o mesmo cálculo do Custo de pessoal, sem nunca mandar o custo de uma pessoa), o catálogo com o
 * custo atual, o RESULTADO PREVISTO, os modelos de composição e os capítulos padrão da empresa. Tudo filtrado pela
 * empresa. As regras puras estão em lib/projetos/custo.ts.
 */
import { prisma } from "@/lib/prisma";
import { pode, type Permissoes } from "@/lib/permissoes";
import { calcularCusto, MODELOS_PADRAO, type Regime } from "@/lib/folha/calculo";
import { dadosDoColaborador, ITENS_FIXOS_DA_FICHA, listarModelos, modeloAplicado, type ModeloResumo } from "@/lib/folha/server";
import { custosParaTela } from "@/lib/estoque/composicao-server";
import { totalPlanilha, type CapituloGrade } from "@/lib/projetos/planilha";
import {
  aplicarComposicao, CAPITULOS_PADRAO_SISTEMA, capituloComoModelo, custoDiaDoColaborador, grupoDe, mediaDaFuncao, receitaDaObra, resultadoPrevisto,
  type ComposicaoEntrada, type MediaFuncao, type ResultadoPrevisto,
} from "@/lib/projetos/custo";
import { carregarPlanilha } from "@/lib/projetos/planilha-server";
import { ErroProjeto, MSG_PROJETO_NAO_ENCONTRADO } from "@/lib/projetos/servidor";
import type { GrupoCusto } from "@/lib/projetos/planilha";

type Usuario = { permissoes?: unknown; role?: string | null } | null | undefined;

/** Vê o custo da obra: Projetos › Ver custo e margem (o papel técnico nunca; o administrador sempre) */
export function podeVerCustoDaObra(u: Usuario): boolean {
  if (!u || u.role === "TECNICO") return false;
  return pode(u.permissoes as Permissoes, "projetos", "verCusto", u.role ?? undefined);
}
/** Vê de onde veio o custo por dia da função (quantas pessoas): Financeiro › Custo de pessoal */
export function podeVerOrigemMaoDeObra(u: Usuario): boolean {
  if (!u || u.role === "TECNICO") return false;
  return pode(u.permissoes as Permissoes, "financeiro", "folha", u.role ?? undefined);
}
/** Recalcula o custo da mão de obra (congela o custo de hoje nas horas antigas): Projetos › Editar e Ver custo e margem e
 *  Financeiro › Custo de pessoal (o administrador sempre) */
export function podeRecalcularMaoDeObra(u: Usuario): boolean {
  return podeVerCustoDaObra(u) && podeVerOrigemMaoDeObra(u) && pode(u!.permissoes as Permissoes, "projetos", "editar", u!.role ?? undefined);
}

const num = (d: { toString(): string } | number | null | undefined) => (d === null || d === undefined ? null : Number(d));

/* ───────── mão de obra: a média da função ───────── */

/**
 * A média do custo por dia de cada função ativa da empresa, pelos colaboradores ativos dela (o custo do mês do Custo de
 * pessoal — salário, encargos do modelo aplicado e benefícios — ÷ os dias de trabalho). Só a MÉDIA sai daqui.
 */
export async function mediasPorFuncao(empresaId: string, podeVerOrigem: boolean): Promise<MediaFuncao[]> {
  const [cargos, colaboradores, gravados] = await Promise.all([
    prisma.cargo.findMany({ where: { empresaId, ativo: true }, select: { id: true, nome: true }, orderBy: { nome: "asc" } }),
    prisma.tecnico.findMany({ where: { empresaId, ativo: true, cargoId: { not: null } }, select: { cargoId: true, salario: true, folha: true, folhaItensFixos: ITENS_FIXOS_DA_FICHA } }),
    listarModelos(empresaId),
  ]);
  // Sem modelos de encargos gravados (a empresa nunca abriu o Custo de pessoal), valem os do sistema, sem gravar nada
  const modelos: ModeloResumo[] = gravados.length ? gravados : MODELOS_PADRAO.map((m, i) => ({ id: `padrao-${i}`, nome: m.nome, regime: m.regime, padrao: true, ativo: true, itens: m.itens }));
  const porCargo = new Map<string, number[]>();
  for (const c of colaboradores) {
    const dados = dadosDoColaborador(c);
    const custo = calcularCusto(dados, modeloAplicado(modelos, dados.regime as Regime, c.folha?.modeloEncargosId)?.itens ?? []);
    const dia = custoDiaDoColaborador(custo.total, dados.regime, dados.diasMes ?? null);
    if (dia > 0) porCargo.set(c.cargoId!, [...(porCargo.get(c.cargoId!) ?? []), dia]);
  }
  return cargos.map((c) => mediaDaFuncao(c, porCargo.get(c.id) ?? [], podeVerOrigem));
}

/* ───────── catálogo ───────── */

/** Os produtos ativos da empresa para a linha de custo do catálogo (o custo vem na hora de escolher) */
export async function catalogo(empresaId: string) {
  const ps = await prisma.produto.findMany({ where: { empresaId, ativo: true, kit: { is: null } }, select: { id: true, nome: true, unidade: true, codigo: true }, orderBy: { nome: "asc" } });
  return ps.map((p) => ({ id: p.id, nome: p.nome, unidade: p.unidade, codigo: p.codigo }));
}
/** O custo atual dos produtos pedidos, só os da empresa: o médio, o da última nota ou o informado no cadastro */
export const custosAtuais = (empresaId: string, ids: string[]) => custosParaTela(empresaId, ids) as Promise<Record<string, number>>;

/* ───────── resultado previsto ───────── */

export async function resultadoDaObra(empresaId: string, projetoId: string): Promise<ResultadoPrevisto> {
  const p = await prisma.projeto.findFirst({ where: { id: projetoId, empresaId }, select: { valorFechado: true, etapas: { select: { valor: true } }, aditivos: { where: { situacao: "APROVADO" }, select: { valor: true } } } });
  if (!p) throw new ErroProjeto(null, MSG_PROJETO_NAO_ENCONTRADO, 404);
  const [contrato, custo] = await Promise.all([carregarPlanilha(empresaId, projetoId, "CONTRATO"), carregarPlanilha(empresaId, projetoId, "CUSTO")]);
  const comValor = p.etapas.filter((e) => e.valor !== null);
  const totalEtapas = comValor.length ? comValor.reduce((s, e) => s + Number(e.valor), 0) : null;
  // O-6: com valor fechado, a receita é o valor vigente (o valor fechado + os aditivos aprovados); sem ele, a planilha do
  // contrato já traz os itens dos aditivos
  const vigente = p.valorFechado === null ? null : Math.round((Number(p.valorFechado) + p.aditivos.reduce((s, a) => s + Number(a.valor), 0)) * 100) / 100;
  const receita = receitaDaObra(vigente, contrato.capitulos.length ? contrato.total : null, totalEtapas);
  return resultadoPrevisto(receita, custo.capitulos);
}

/* ───────── modelos de composição ───────── */

const SELECT_COMPOSICAO = {
  id: true, nome: true, unidade: true, grupo: true, ativo: true,
  itens: { orderBy: { ordem: "asc" as const }, select: { id: true, descricao: true, unidade: true, quantidade: true, custoUnitario: true, produtoId: true } },
};
type ComposicaoBanco = { id: string; nome: string; unidade: string | null; grupo: string | null; ativo: boolean; itens: { id: string; descricao: string; unidade: string | null; quantidade: unknown; custoUnitario: unknown; produtoId: string | null }[] };
const daComposicao = (c: ComposicaoBanco) => {
  const itens = c.itens.map((i) => ({ id: i.id, descricao: i.descricao, unidade: i.unidade, quantidade: Number(i.quantidade), custoUnitario: Number(i.custoUnitario), produtoId: i.produtoId }));
  return { id: c.id, nome: c.nome, unidade: c.unidade, grupo: c.grupo, ativo: c.ativo, itens, custoUnidade: totalPlanilha([{ itens: itens.map((i) => ({ quantidade: i.quantidade, valorUnitario: i.custoUnitario })) }]) };
};
export type ComposicaoTela = ReturnType<typeof daComposicao>;

export const MSG_MODELO_DUPLICADO = "Já existe um modelo com este nome.";
const MSG_MODELO_NAO_ENCONTRADO = "Modelo não encontrado. Atualize a página.";

export async function listarComposicoes(empresaId: string): Promise<ComposicaoTela[]> {
  const l = await prisma.projetoComposicao.findMany({ where: { empresaId }, orderBy: { nome: "asc" }, select: SELECT_COMPOSICAO });
  return l.map(daComposicao);
}

async function produtosDaEmpresa(empresaId: string, itens: { produtoId: string | null }[]) {
  const ids = [...new Set(itens.map((i) => i.produtoId).filter((x): x is string => !!x))];
  if (!ids.length) return;
  const ok = new Set((await prisma.produto.findMany({ where: { empresaId, id: { in: ids } }, select: { id: true } })).map((p) => p.id));
  const k = itens.findIndex((i) => i.produtoId && !ok.has(i.produtoId));
  if (k >= 0) throw new ErroProjeto(`itens.${k}.descricao`, "Produto não encontrado. Atualize a página.", 404);
}
const nomeLivre = async (empresaId: string, nome: string, exceto?: string) => {
  const outro = await prisma.projetoComposicao.findFirst({ where: { empresaId, nome: { equals: nome, mode: "insensitive" }, ...(exceto && { id: { not: exceto } }) }, select: { id: true } });
  if (outro) throw new ErroProjeto("nome", MSG_MODELO_DUPLICADO, 409);
};
const dadosItens = (empresaId: string, itens: ComposicaoEntrada["itens"]) => itens.map((i, k) => ({ empresaId, ordem: k + 1, descricao: i.descricao, unidade: i.unidade, quantidade: i.quantidade, custoUnitario: i.custoUnitario, produtoId: i.produtoId }));

export async function criarComposicao(empresaId: string, d: ComposicaoEntrada): Promise<ComposicaoTela> {
  await nomeLivre(empresaId, d.nome);
  await produtosDaEmpresa(empresaId, d.itens);
  const c = await prisma.projetoComposicao.create({ data: { empresaId, nome: d.nome, unidade: d.unidade, grupo: d.grupo, itens: { create: dadosItens(empresaId, d.itens) } }, select: SELECT_COMPOSICAO });
  return daComposicao(c);
}

/** Edita o modelo: o cadastro e a lista inteira de itens (o que a tela manda). As obras que já o aplicaram não mudam. */
export async function editarComposicao(empresaId: string, id: string, d: ComposicaoEntrada & { ativo?: boolean }): Promise<ComposicaoTela> {
  const atual = await prisma.projetoComposicao.findFirst({ where: { id, empresaId }, select: { id: true } });
  if (!atual) throw new ErroProjeto(null, MSG_MODELO_NAO_ENCONTRADO, 404);
  await nomeLivre(empresaId, d.nome, id);
  await produtosDaEmpresa(empresaId, d.itens);
  const c = await prisma.$transaction(async (tx) => {
    await tx.projetoComposicaoItem.deleteMany({ where: { composicaoId: id } });
    return tx.projetoComposicao.update({
      where: { id }, select: SELECT_COMPOSICAO,
      data: { nome: d.nome, unidade: d.unidade, grupo: d.grupo, ...(d.ativo !== undefined && { ativo: d.ativo }), itens: { create: dadosItens(empresaId, d.itens) } },
    });
  });
  return daComposicao(c);
}

export async function excluirComposicao(empresaId: string, id: string) {
  const r = await prisma.projetoComposicao.deleteMany({ where: { id, empresaId } });
  if (!r.count) throw new ErroProjeto(null, MSG_MODELO_NAO_ENCONTRADO, 404);
}

/**
 * O modelo aplicado com o multiplicador: os itens para a grade (a pessoa confere e salva), com o custo atual dos produtos
 * do catálogo, e o capítulo sugerido (o nome e o grupo do modelo). Não grava nada.
 */
export async function aplicarComposicaoDaEmpresa(empresaId: string, id: string, multiplicador: number): Promise<CapituloGrade> {
  const c = await prisma.projetoComposicao.findFirst({ where: { id, empresaId }, select: SELECT_COMPOSICAO });
  if (!c) throw new ErroProjeto("composicaoId", MSG_MODELO_NAO_ENCONTRADO, 404);
  const m = daComposicao(c);
  const custos = await custosAtuais(empresaId, m.itens.map((i) => i.produtoId).filter((x): x is string => !!x));
  const nome = `${m.nome} × ${String(multiplicador).replace(".", ",")}${m.unidade ? ` ${m.unidade}` : ""}`;
  return { id: null, codigo: null, nome: nome.slice(0, 160), grupo: m.grupo ? grupoDe(m.grupo) : null, itens: aplicarComposicao(m.itens, multiplicador, new Map(Object.entries(custos))) };
}

/** Salva um capítulo (gravado) da planilha de custo como modelo: a quantidade por 1 unidade (÷ as unidades do capítulo) */
export async function capituloComoComposicao(empresaId: string, capituloId: string, d: { nome: string; unidade: string | null; unidades: number }): Promise<ComposicaoTela> {
  const cap = await prisma.projetoCapitulo.findFirst({
    where: { id: capituloId, empresaId, planilha: "CUSTO" },
    select: { grupo: true, itens: { orderBy: { ordem: "asc" }, select: { descricao: true, unidade: true, quantidade: true, valorUnitario: true, produtoId: true, pessoas: true } } },
  });
  if (!cap) throw new ErroProjeto("capituloId", "Capítulo não encontrado. Salve a planilha antes.", 404);
  // A mão de obra não vira modelo (o custo por dia é da obra); os demais itens vão
  const itens = cap.itens.filter((i) => i.pessoas === null).map((i) => ({ descricao: i.descricao, unidade: i.unidade, quantidade: Number(i.quantidade), valorUnitario: Number(i.valorUnitario), produtoId: i.produtoId }));
  if (!itens.length) throw new ErroProjeto("capituloId", "O capítulo não tem itens de material ou serviço para virar modelo.", 400);
  return criarComposicao(empresaId, { nome: d.nome, unidade: d.unidade, grupo: grupoDe(cap.grupo), itens: capituloComoModelo(itens, d.unidades) });
}

/* ───────── capítulos padrão da empresa ───────── */

export async function capitulosPadrao(empresaId: string): Promise<{ capitulos: { nome: string; grupo: GrupoCusto }[]; daEmpresa: boolean }> {
  const l = await prisma.projetoCapituloPadrao.findMany({ where: { empresaId }, orderBy: { ordem: "asc" }, select: { nome: true, grupo: true } });
  return l.length ? { capitulos: l.map((c) => ({ nome: c.nome, grupo: grupoDe(c.grupo) })), daEmpresa: true } : { capitulos: [...CAPITULOS_PADRAO_SISTEMA], daEmpresa: false };
}
/** Grava os capítulos padrão da empresa (a lista inteira); as obras que já começaram não mudam */
export async function salvarCapitulosPadrao(empresaId: string, capitulos: { nome: string; grupo: GrupoCusto }[]) {
  await prisma.$transaction([
    prisma.projetoCapituloPadrao.deleteMany({ where: { empresaId } }),
    prisma.projetoCapituloPadrao.createMany({ data: capitulos.map((c, k) => ({ empresaId, ordem: k + 1, nome: c.nome, grupo: c.grupo })) }),
  ]);
  return capitulosPadrao(empresaId);
}
