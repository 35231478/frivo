import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { motivoCategoriaDaConta, type TipoCategoria } from "@/lib/financeiro/plano-categorias";

/**
 * Isolamento multi-tenant dos VÍNCULOS recebidos no corpo das requisições: todo id que aponta
 * para outro cadastro (cargo, perfil, tipo de OS, tabela de preço, catálogo…) precisa ser da
 * empresa da sessão. Id de outra empresa (ou inexistente) é recusado com 400, sem dizer se ele
 * existe em outro lugar.
 *
 *   await validarRefEmpresa("cargo", body.cargoId, empresaId, "Cargo");
 *   await validarRefsEmpresa("tipoOs", body.competenciaIds, empresaId, "Competência");
 *
 * Vazio/null/undefined = "sem vínculo" (passa). Não exige `ativo`: um vínculo antigo com um
 * cadastro inativado continua valendo (inativo não pode quebrar o passado).
 */

/** Modelos com `empresaId` que aparecem como vínculo em requisições. */
export type ModeloRef =
  | "cliente" | "cargo" | "perfilAcesso" | "tipoOs" | "tabelaPreco" | "servico" | "produto"
  | "checklistTemplate" | "unidade" | "tecnico" | "equipe" | "veiculo" | "formularioTemplate"
  | "prazoTemplate" | "tipoEquipamentoCustom" | "categoriaFinanceira" | "fornecedor" | "centroCusto" | "contaBancaria" | "categoriaProduto" | "marca" | "kitMaterial"
  | "relatorioModelo"
  | "ordemServico" | "orcamento" | "pedidoCompraInterno"
  // NF-e de produto (PR1): a natureza da regra fiscal
  | "naturezaOperacao";

export class ErroRefEmpresa extends Error {}

type Delegate = { count: (args: { where: Record<string, unknown> }) => Promise<number> };
/** Padrão: fora de transação. Quem já está numa (ex.: a importação por planilha) passa a dela. */
type Db = Prisma.TransactionClient | typeof prisma;
const delegate = (modelo: ModeloRef, db: Db = prisma) => (db as unknown as Record<ModeloRef, Delegate>)[modelo];

/**
 * `opts.novoAtivo`: escolha NOVA precisa estar ativa (mesma regra do SeletorCadastro). Os ids em
 * `opts.manter` (o que o registro já usa) continuam aceitos mesmo inativos.
 */
export interface OpcoesRef { novoAtivo?: boolean; manter?: readonly (string | null | undefined)[]; db?: Db }

const limpos = (ids: readonly (string | null | undefined)[] | null | undefined) =>
  [...new Set((ids ?? []).filter((x): x is string => typeof x === "string" && x.length > 0))];

export async function validarRefsEmpresa(
  modelo: ModeloRef, ids: readonly (string | null | undefined)[] | null | undefined, empresaId: string, rotulo: string, opts: OpcoesRef = {},
) {
  const unicos = limpos(ids);
  if (!unicos.length) return;
  const manter = new Set(limpos(opts.manter));
  const novos = opts.novoAtivo ? unicos.filter((i) => !manter.has(i)) : [];
  // As duas conferências saem juntas; o recado continua na ordem de antes (de outra empresa vem primeiro)
  const [n, ativos] = await Promise.all([
    delegate(modelo, opts.db).count({ where: { id: { in: unicos }, empresaId } }),
    novos.length ? delegate(modelo, opts.db).count({ where: { id: { in: novos }, empresaId, ativo: true } }) : 0,
  ]);
  if (n !== unicos.length) throw new ErroRefEmpresa(`${rotulo}: opção inválida. Escolha de novo.`);
  if (ativos !== novos.length) throw new ErroRefEmpresa(`${rotulo}: opção inativa. Escolha uma ativa.`);
}

export async function validarRefEmpresa(modelo: ModeloRef, id: string | null | undefined, empresaId: string, rotulo: string, opts: OpcoesRef = {}) {
  return validarRefsEmpresa(modelo, [id], empresaId, rotulo, opts);
}

/**
 * Categoria financeira de uma conta (a receber / a pagar) — o vínculo é o ID (Leva 5.1).
 * `undefined` = não mexe; vazio/null = sem categoria. Senão: categoria da empresa; escolha NOVA
 * precisa estar ativa (manter a `atual`, mesmo inativa, é aceito). Devolve o que gravar, com o nome
 * da categoria (cópia só como histórico/fallback — a tela mostra o nome da categoria ligada).
 */
export async function categoriaParaGravar(categoriaId: string | null | undefined, empresaId: string, atual?: string | null, tipoConta?: TipoCategoria, db: Db = prisma):
  Promise<{ categoriaId?: string | null; nome?: string | null }> {
  if (categoriaId === undefined) return {};
  if (!categoriaId) return { categoriaId: null, nome: null };
  const [c] = await Promise.all([
    db.categoriaFinanceira.findFirst({ where: { id: categoriaId, empresaId }, select: { id: true, nome: true, tipo: true, grupo: true } }),
    validarRefEmpresa("categoriaFinanceira", categoriaId, empresaId, "Categoria financeira", { novoAtivo: true, manter: [atual], db }),
  ]);
  // Plano de categorias (PR 2): grupo nunca; a do outro lado só se a conta já a tinha. Sem tipo = "A classificar", vale dos dois lados.
  if (c && tipoConta) {
    const motivo = motivoCategoriaDaConta(c, tipoConta, [atual]);
    if (motivo) throw new ErroRefEmpresa(motivo);
  }
  return { categoriaId, nome: c?.nome ?? null };
}

/**
 * Fornecedor da conta a pagar — o vínculo é o ID (Leva 5.2). `undefined` = não mexe; senão: fornecedor
 * da empresa; escolha NOVA precisa estar ativa (manter o `atual`, mesmo inativo, é aceito). Devolve o
 * que gravar, com nome e documento do cadastro (cópia só como histórico/fallback em texto).
 */
export async function fornecedorParaGravar(fornecedorId: string | null | undefined, empresaId: string, atual?: string | null, db: Db = prisma):
  Promise<{ fornecedorId?: string; nome?: string; documento?: string | null }> {
  if (fornecedorId === undefined || fornecedorId === null || fornecedorId === "") return {};
  const [f] = await Promise.all([
    db.fornecedor.findFirst({ where: { id: fornecedorId, empresaId }, select: { nome: true, documento: true } }),
    validarRefEmpresa("fornecedor", fornecedorId, empresaId, "Fornecedor", { novoAtivo: true, manter: [atual], db }),
  ]);
  return { fornecedorId, nome: f?.nome ?? "", documento: f?.documento ?? null };
}

/**
 * O colaborador da conta a pagar (salário, pró-labore: o grupo Colaboradores do seletor de fornecedor). `undefined` =
 * não mexe; vazio/null = sem colaborador. Senão: colaborador da empresa; escolha NOVA precisa estar ativa (manter o
 * `atual`, mesmo inativo, é aceito). Devolve o nome, que a conta guarda no texto do favorecido.
 */
export async function colaboradorParaGravar(tecnicoId: string | null | undefined, empresaId: string, atual?: string | null):
  Promise<{ tecnicoId?: string | null; nome?: string }> {
  if (tecnicoId === undefined) return {};
  if (!tecnicoId) return { tecnicoId: null };
  const [t] = await Promise.all([
    prisma.tecnico.findFirst({ where: { id: tecnicoId, empresaId }, select: { nome: true } }),
    validarRefEmpresa("tecnico", tecnicoId, empresaId, "Colaborador", { novoAtivo: true, manter: [atual] }),
  ]);
  return { tecnicoId, nome: t?.nome ?? "" };
}

/**
 * Centro de custo de uma conta a pagar (E2.1) — o vínculo é o ID. `undefined` = não mexe; vazio/null =
 * sem centro. Senão: centro da empresa; escolha NOVA precisa estar ativa (manter o `atual`, mesmo
 * inativo, é aceito).
 */
export async function centroCustoParaGravar(centroCustoId: string | null | undefined, empresaId: string, atual?: string | null, db: Db = prisma):
  Promise<{ centroCustoId?: string | null }> {
  if (centroCustoId === undefined) return {};
  if (!centroCustoId) return { centroCustoId: null };
  await validarRefEmpresa("centroCusto", centroCustoId, empresaId, "Centro de custo", { novoAtivo: true, manter: [atual], db });
  return { centroCustoId };
}

/**
 * Conta bancária de uma conta a receber — o vínculo é o ID. `undefined` = não mexe; vazio/null = sem
 * conta. Senão: conta da empresa; escolha NOVA precisa estar ativa (manter a `atual` é aceito). Devolve
 * também o nome, gravado em `banco` (texto) como histórico/fallback e para o filtro da lista.
 */
export async function contaBancariaParaGravar(contaBancariaId: string | null | undefined, empresaId: string, atual?: string | null, db: Db = prisma):
  Promise<{ contaBancariaId?: string | null; banco?: string | null }> {
  if (contaBancariaId === undefined) return {};
  if (!contaBancariaId) return { contaBancariaId: null };
  const [c] = await Promise.all([
    db.contaBancaria.findFirst({ where: { id: contaBancariaId, empresaId }, select: { nome: true } }),
    validarRefEmpresa("contaBancaria", contaBancariaId, empresaId, "Conta bancária", { novoAtivo: true, manter: [atual], db }),
  ]);
  return { contaBancariaId, banco: c?.nome ?? null };
}

/** Converte o erro em resposta 400 (ou devolve null se não for erro de vínculo). */
export function respostaRefEmpresa(e: unknown) {
  return e instanceof ErroRefEmpresa ? NextResponse.json({ erro: e.message }, { status: 400 }) : null;
}
