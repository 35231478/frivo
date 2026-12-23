/**
 * DRE e Visão de caixa no servidor (lib/financeiro/dre.ts): só da empresa.
 * - DRE (competência): as linhas da Visão de competência do ano (as mesmas regras da tela de Competência) e as
 *   retenções na fonte das faturas: a receita bruta vai pelo valor da nota e as retenções saem em Deduções (17/12).
 *   A perda de contas a receber sai em linha própria, em Despesas operacionais (D-13, lib/financeiro/perdas-dre).
 *   Juros, multa, desconto e tarifa entram na data da baixa, cada um na categoria padrão dele (22/12).
 * - Visão de caixa (realizado): as linhas realizadas do extrato do ano que mexem no saldo, sem transferência e sem
 *   saldo inicial (as mesmas do Fluxo de caixa realizado).
 */
import { prisma } from "@/lib/prisma";
import { anoBR } from "@/lib/fuso";
import { um, type ParamsUrl } from "@/lib/listagem";
import { extratoDaEmpresa } from "@/lib/financeiro/extrato-server";
import { foraDosTotais } from "@/lib/financeiro/extrato";
import { categoriasDaEmpresa } from "@/lib/financeiro/fluxo-caixa-server";
import type { CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";
import { anosDoSeletor } from "@/lib/financeiro/fluxo-mensal";
import { montarDre, type BaseDre, type Dre, type MovimentoDre } from "@/lib/financeiro/dre";
import type { Db } from "@/lib/financeiro/movimentos-server";
import { categoriasDeRetencao } from "@/lib/financeiro/relatorio-retencoes";
import { categoriasDePerda } from "@/lib/financeiro/perdas-dre";
import { categoriasDeEncargo } from "@/lib/financeiro/encargos-baixa";
import { dividirPelosRateios, movimentosCompetencia } from "@/lib/financeiro/dre-centros-server";
import { contaDaLinha } from "@/lib/financeiro/extrato-acoes";
import { origemDaLinhaDoExtrato, type MovimentoComOrigem } from "@/lib/financeiro/centros-lancamentos";
import { gruposDreDaEmpresa } from "@/lib/financeiro/grupos-dre-server";
import { categoriasDosGruposDre, type GrupoDreProprio } from "@/lib/financeiro/grupos-dre";

export interface DreDaEmpresa extends Dre {
  base: BaseDre;
  anos: number[];
  centro: string | null;
  centros: { id: string; nome: string }[];
  /** O plano da empresa (DRE configurável: a tela Linhas da DRE) */
  categorias: CategoriaFinanceiraOpcao[];
  /** DRE gerencial: os grupos próprios da DRE (a tela Grupos da DRE) */
  gruposDre: GrupoDreProprio[];
}

export function lerAnoDre(v: string | undefined, anoAtual: number): number {
  const n = Number(v);
  return /^\d{4}$/.test(v ?? "") && n >= 2000 && n <= 2100 ? n : anoAtual;
}

/**
 * Os valores do ano, cada um dividido pelo rateio da conta de onde veio (a mesma fonte da DRE por centro de custo):
 * a conta com rateio entra em cada categoria e centro na proporção gravada, e o filtro de centro pega a parte dele.
 */
export async function movimentosDoAno(empresaId: string, base: BaseDre, ano: number, agora: Date, db: Db = prisma): Promise<MovimentoDre[]> {
  const faixa = { de: `${ano}-01-01`, ate: `${ano}-12-31` };
  if (base === "competencia") return (await movimentosCompetencia(empresaId, faixa, agora, db)).movimentos;
  // Todas as contas, também as inativadas depois: o recebido numa conta encerrada continua sendo receita daquele mês
  // (como na DRE de competência e na Análise de pagamentos e recebimentos; caçada de relatórios RL2-1)
  const e = await extratoDaEmpresa(empresaId, faixa, agora, db, { todasAsContas: true });
  const itens = e.linhas.filter((l) => l.realizada && l.movimentaSaldo && !foraDosTotais(l))
    .map((l) => ({ m: { tipo: l.tipo, dia: l.dia, valor: l.valor, categoriaId: l.categoriaId, centroCustoId: l.centroCustoId, origem: origemDaLinhaDoExtrato(l) } as MovimentoComOrigem, conta: contaDaLinha(l) }));
  return (await dividirPelosRateios(empresaId, itens, db)).movimentos;
}

export async function dreDaEmpresa(empresaId: string, base: BaseDre, sp: ParamsUrl, agora: Date = new Date(), db: Db = prisma): Promise<DreDaEmpresa> {
  const anoAtual = anoBR(agora);
  const ano = lerAnoDre(um(sp.ano), anoAtual);
  const [movimentos, categorias, centrosDb, gruposDre] = await Promise.all([
    movimentosDoAno(empresaId, base, ano, agora, db),
    categoriasDaEmpresa(empresaId, db),
    db.centroCusto.findMany({ where: { empresaId }, select: { id: true, nome: true, ativo: true }, orderBy: { nome: "asc" } }),
    gruposDreDaEmpresa(empresaId, db),
  ]);
  const pedido = um(sp.centro) || null;
  const centro = pedido && centrosDb.some((c) => c.id === pedido) ? pedido : null;
  // As retenções na fonte entram em Deduções num grupo próprio (só a DRE de competência tem esses movimentos)
  const dre = montarDre({ ano, movimentos, categorias: [...categorias, ...categoriasDosGruposDre(gruposDre), ...categoriasDeRetencao(), ...categoriasDePerda(), ...categoriasDeEncargo()], centro });
  return {
    ...dre, base, anos: anosDoSeletor(anoAtual, ano), centro, categorias, gruposDre,
    centros: centrosDb.filter((c) => c.ativo || c.id === centro).map((c) => ({ id: c.id, nome: c.nome })),
  };
}
