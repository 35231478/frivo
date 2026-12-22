/**
 * Fluxo de caixa diário no servidor (docs/fluxo-extrato/proposta.md, Parte 4.1): o extrato do mês, só da empresa e
 * das contas escolhidas (lib/financeiro/extrato-server), somado por dia pelas regras puras de
 * lib/financeiro/fluxo-diario. Uma função para a tela, o Exportar e o PDF.
 */
import { prisma } from "@/lib/prisma";
import { hojeBR, mesAtual, type Periodo } from "@/lib/periodo";
import { um, type ParamsUrl } from "@/lib/listagem";
import { extratoDaEmpresa } from "@/lib/financeiro/extrato-server";
import type { ContaDoExtrato } from "@/lib/financeiro/extrato";
import type { Db } from "@/lib/financeiro/movimentos-server";
import { mesDoFluxo, montarFluxoDiario, type FluxoDiario } from "@/lib/financeiro/fluxo-diario";
import { CONTA_EM_BRANCO, foraDosTotais } from "@/lib/financeiro/extrato";
import { lerLado, montarAnalise, type AnaliseCategorias, type LadoAnalise } from "@/lib/financeiro/analise-categorias";
import { chaveDiaCivil } from "@/lib/fuso";
import { CLASSIFICACAO_RECEBER } from "@/lib/financeiro/movimentos-server";
import type { CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";
import { anoDoFluxo, lerVer, montarFluxoMensal, type FluxoMensal, type LancamentoMensal, type VerMensal } from "@/lib/financeiro/fluxo-mensal";

export interface FluxoDiarioDaEmpresa extends FluxoDiario {
  /** "AAAA-MM" */
  mes: string;
  periodo: Periodo;
  /** Todas as contas da empresa (o seletor mostra as ativas) */
  contas: ContaDoExtrato[];
  escolhidas: Set<string>;
  /** O `contas` da URL, para os links (vazio = todas) */
  contasParam: string;
  /** "AAAA-MM-DD" (Brasília) */
  hoje: string;
}

/** O fluxo diário do mês da URL (`mes=AAAA-MM`; os links antigos `mes=N&ano=AAAA` e `aba=` caem no mesmo mês) */
export async function fluxoDiarioDaEmpresa(empresaId: string, sp: ParamsUrl, agora: Date = new Date(), db: Db = prisma): Promise<FluxoDiarioDaEmpresa> {
  const mes = mesDoFluxo({ mes: um(sp.mes), ano: um(sp.ano) }, mesAtual(agora));
  const contasParam = um(sp.contas);
  const e = await extratoDaEmpresa(empresaId, { mes, contas: contasParam || undefined }, agora, db);
  const hoje = hojeBR(agora);
  const fluxo = montarFluxoDiario(e, { de: e.periodo.dias!.de!, ate: e.periodo.dias!.ate! }, hoje);
  return { ...fluxo, mes, periodo: e.periodo, contas: e.contas, escolhidas: e.escolhidas, contasParam, hoje };
}

/** A visão da URL: `visao=mensal` abre o mensal; sem ela, o diário */
export const visaoDoFluxo = (sp: ParamsUrl): "diario" | "mensal" => (um(sp.visao) === "mensal" ? "mensal" : "diario");

/** O previsto do mensal: a receita e a despesa que valem como conta (a cancelada, a perda, a renegociada e o lançamento parcelado ficam fora) */
export const RECEBER_NO_PREVISTO = ["PREVISTO", "A_RECEBER", "ATRASADO", "RECEBIDO"] as const;
export const PAGAR_NO_PREVISTO = ["PENDENTE", "PAGO_PARCIAL", "PAGO_TOTAL", "VENCIDO"] as const;

export interface FluxoMensalDaEmpresa extends FluxoMensal {
  ver: VerMensal;
  contas: ContaDoExtrato[];
  escolhidas: Set<string>;
  contasParam: string;
  /** "AAAA" de hoje (o seletor de ano) */
  anoAtual: number;
}

/**
 * O fluxo mensal do ano da URL (`ano=AAAA`, `contas=`, `ver=`), Parte 4.2. O realizado e o saldo saem do extrato do ano
 * (a mesma conta do diário e do extrato); o previsto, das contas pela data de vencimento, só da empresa e das contas
 * escolhidas (a conta da receita ou da despesa; sem ela, "(Em branco)").
 */
export async function fluxoMensalDaEmpresa(empresaId: string, sp: ParamsUrl, agora: Date = new Date(), db: Db = prisma): Promise<FluxoMensalDaEmpresa> {
  const anoAtual = Number(hojeBR(agora).slice(0, 4));
  const ano = anoDoFluxo({ ano: um(sp.ano) }, anoAtual);
  const contasParam = um(sp.contas);
  const [e, previstos, categorias] = await Promise.all([
    extratoDaEmpresa(empresaId, { de: `${ano}-01-01`, ate: `${ano}-12-31`, contas: contasParam || undefined }, agora, db),
    previstosDaEmpresa(empresaId, { de: `${ano}-01-01`, ate: `${ano}-12-31` }, db),
    categoriasDaEmpresa(empresaId, db),
  ]);
  // O realizado: as linhas do extrato que já aconteceram e mexem no saldo (as mesmas do diário)
  const realizados = e.linhas.filter((l) => l.realizada && l.movimentaSaldo)
    .map((l) => ({ dia: l.dia, tipo: l.tipo, valor: l.valor, origem: l.origem, categoriaId: l.categoriaId, categoria: l.categoria }));
  const fluxo = montarFluxoMensal({ ano, saldoAnterior: e.saldoAnterior, realizados, previstos: daContas(previstos, e.escolhidas), categorias });
  return { ...fluxo, ver: lerVer(um(sp.ver)), contas: e.contas, escolhidas: e.escolhidas, contasParam, anoAtual };
}

export const categoriasDaEmpresa = (empresaId: string, db: Db = prisma): Promise<CategoriaFinanceiraOpcao[]> =>
  db.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, cor: true, ativo: true, tipo: true, grupo: true, grupoId: true, codigo: true, linhaDre: true, dreGrupoId: true }, orderBy: { nome: "asc" } });

/** Uma conta no previsto, com a conta bancária dela (o filtro de conta) */
export type PrevistoComConta = LancamentoMensal & { contaBancariaId: string | null };

/**
 * O previsto (Parte 4.2 e 4.3): as contas a receber e a pagar com vencimento nos dias ("AAAA-MM-DD", inclusivos), pelo
 * valor, pagas ou não, só da empresa. A cancelada, a perda, a renegociada e o lançamento parcelado ficam fora.
 */
export async function previstosDaEmpresa(empresaId: string, dias: { de: string; ate: string }, db: Db = prisma): Promise<PrevistoComConta[]> {
  const gte = new Date(`${dias.de}T00:00:00Z`);
  const lt = new Date(new Date(`${dias.ate}T00:00:00Z`).getTime() + 86_400_000);
  const [receber, pagar] = await Promise.all([
    db.contaReceber.findMany({
      where: { empresaId, excluidaEm: null, status: { in: [...RECEBER_NO_PREVISTO] }, dataVencimento: { gte, lt } },
      select: { valor: true, dataVencimento: true, contaBancariaId: true, ...CLASSIFICACAO_RECEBER },
    }),
    db.contaPagar.findMany({
      where: { empresaId, status: { in: [...PAGAR_NO_PREVISTO] }, dataVencimento: { gte, lt } },
      select: { valorTotal: true, dataVencimento: true, contaBancariaId: true, categoriaId: true },
    }),
  ]);
  return [
    ...receber.map((c) => ({
      dia: chaveDiaCivil(c.dataVencimento!), tipo: "ENTRADA" as const, valor: Number(c.valor), categoriaId: c.categoriaId, categoria: c.categoria,
      contaBancariaId: c.contaBancariaId,
    })),
    ...pagar.map((c) => ({
      dia: chaveDiaCivil(c.dataVencimento!), tipo: "SAIDA" as const, valor: Number(c.valorTotal), categoriaId: c.categoriaId, contaBancariaId: c.contaBancariaId,
    })),
  ];
}

/** Só os das contas escolhidas (sem conta = "(Em branco)") */
export const daContas = (lista: PrevistoComConta[], escolhidas: Set<string>) =>
  lista.filter((l) => escolhidas.has(l.contaBancariaId ?? CONTA_EM_BRANCO));

export interface AnaliseDaEmpresa extends AnaliseCategorias {
  periodo: Periodo;
  /** Os dias do período ("AAAA-MM-DD") */
  dias: { de: string; ate: string };
  lado: LadoAnalise;
  contas: ContaDoExtrato[];
  escolhidas: Set<string>;
  contasParam: string;
}

/**
 * Análise por categorias (Parte 4.3) do período da URL (o mesmo do extrato: `mes=`, `de=`/`ate=` ou os atalhos), das
 * contas escolhidas, no Realizado (o extrato) ou no Previsto (as contas pelo vencimento).
 */
/** Os lançamentos da análise por categorias (realizado do extrato ou previsto das contas), do período e das contas da URL */
export async function lancamentosDaAnalise(empresaId: string, sp: ParamsUrl, agora: Date = new Date(), db: Db = prisma) {
  const contasParam = um(sp.contas);
  const lado = lerLado(um(sp.lado));
  // Sem período na URL, o mês de hoje
  const params = { de: um(sp.de), ate: um(sp.ate), mes: um(sp.mes), periodo: um(sp.periodo), ref: um(sp.ref), contas: contasParam || undefined };
  const e = await extratoDaEmpresa(empresaId, params, agora, db);
  const dias = { de: e.periodo.dias?.de ?? `${mesAtual(agora)}-01`, ate: e.periodo.dias?.ate ?? hojeBR(agora) };
  const [previstos, categorias] = await Promise.all([
    lado === "previsto" ? previstosDaEmpresa(empresaId, dias, db) : Promise.resolve([]),
    categoriasDaEmpresa(empresaId, db),
  ]);
  const lancamentos: LancamentoMensal[] = lado === "previsto"
    ? daContas(previstos, e.escolhidas)
    : e.linhas.filter((l) => l.realizada && l.movimentaSaldo && !foraDosTotais(l))
      .map((l) => ({ dia: l.dia, tipo: l.tipo, valor: l.valor, categoriaId: l.categoriaId, categoria: l.categoria }));
  return { lancamentos, categorias, periodo: e.periodo, dias, lado, contas: e.contas, escolhidas: e.escolhidas, contasParam };
}

export async function analiseCategoriasDaEmpresa(empresaId: string, sp: ParamsUrl, agora: Date = new Date(), db: Db = prisma): Promise<AnaliseDaEmpresa> {
  const { lancamentos, categorias, ...resto } = await lancamentosDaAnalise(empresaId, sp, agora, db);
  return { ...montarAnalise(lancamentos, categorias), ...resto };
}
