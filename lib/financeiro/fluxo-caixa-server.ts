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
import { saldosDaEmpresa, type Db } from "@/lib/financeiro/movimentos-server";
import { somaSaldos } from "@/lib/financeiro/movimentos";
import { contaDaLinha } from "@/lib/financeiro/extrato-acoes";
import { origemDaLinhaDoExtrato, type MovimentoComOrigem, type OrigemLancamento } from "@/lib/financeiro/centros-lancamentos";
import { dividirPelosRateios } from "@/lib/financeiro/dre-centros-server";
import { idsDe } from "@/lib/leitura-direta";
import { lerContasPagar, lerContasReceber } from "@/lib/financeiro/leitura-direta";
import { origensDasContas } from "@/lib/financeiro/origem-contas-server";
import { SEM_VALOR, listaDaUrl, type OpcaoChip } from "@/lib/financeiro/relacao-contas";
import { dividirPorCategoria, type ContaDoValor } from "@/lib/financeiro/rateio-categorias-server";
import { mesDoFluxo, montarFluxoDiario, type FluxoDiario } from "@/lib/financeiro/fluxo-diario";
import { previsoesDeCompra } from "@/lib/compras/previsao-server";
import { CONTA_EM_BRANCO, ehCompraPrevista, foraDosTotais } from "@/lib/financeiro/extrato";
import { lerLado, montarAnalise, type AnaliseCategorias, type LadoAnalise } from "@/lib/financeiro/analise-categorias";
import { chaveDiaCivil } from "@/lib/fuso";
import type { CategoriaFinanceiraOpcao } from "@/lib/financeiro/categoria";
import { anoDoFluxo, lerVer, montarFluxoMensal, type FluxoMensal, type LancamentoMensal, type VerMensal } from "@/lib/financeiro/fluxo-mensal";

export interface FluxoDiarioDaEmpresa extends FluxoDiario {
  /** Quanto do previsto do mês vem de Pedidos de compra em aberto */
  comprasPrevistas: number;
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
  const e = await extratoDaEmpresa(empresaId, { mes, contas: contasParam || undefined }, agora, db, { comPedidosDeCompra: true, marcasDepois: true });
  const hoje = hojeBR(agora);
  const fluxo = montarFluxoDiario(e, { de: e.periodo.dias!.de!, ate: e.periodo.dias!.ate! }, hoje);
  const comprasPrevistas = Math.round(e.linhas.filter((l) => ehCompraPrevista(l) && l.movimentaSaldo).reduce((s, l) => s + l.valor, 0) * 100) / 100;
  return { ...fluxo, comprasPrevistas, mes, periodo: e.periodo, contas: e.contas, escolhidas: e.escolhidas, contasParam, hoje };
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
  /** Os centros de custo do filtro (null = todos): com ele, não há linhas de saldo */
  centros: string[] | null;
  opcoesCentro: OpcaoChip[];
}

/** Um valor do mensal, já dividido pelo rateio da conta, com o centro de custo e a conta de onde veio */
export type MovimentoMensal = MovimentoComOrigem & { linha: string; categoria?: string | null };

/**
 * Os valores do mensal: a mesma fonte para a tabela, o Exportar e os lançamentos de cada célula
 * (lancamentos-fluxo-server). O realizado são as linhas do extrato que já aconteceram e mexem no saldo.
 */
export async function movimentosDoMensal(empresaId: string, ano: number, contasParam: string, agora: Date, db: Db) {
  const dias = { de: `${ano}-01-01`, ate: `${ano}-12-31` };
  const [e, { previstos: todosPrevistos, receber, pagar }] = await Promise.all([
    extratoDaEmpresa(empresaId, { ...dias, contas: contasParam || undefined }, agora, db, { comPedidosDeCompra: true, marcasDepois: true }), lerPrevistos(empresaId, dias, db),
  ]);
  const previstos = daContas(todosPrevistos, e.escolhidas);
  const origens = origensDasContas(receber, pagar);
  const dividir = async (itens: { m: MovimentoMensal; conta: ContaDoValor | null }[]) => (await dividirPelosRateios(empresaId, itens, db)).movimentos as MovimentoMensal[];
  const [realizados, abertos] = await Promise.all([
    dividir(e.linhas.filter((l) => l.realizada && l.movimentaSaldo).map((l) => ({
      m: { tipo: l.tipo, dia: l.dia, valor: l.valor, categoriaId: l.categoriaId, categoria: l.categoria, centroCustoId: l.centroCustoId, linha: l.origem, origem: origemDaLinhaDoExtrato(l) },
      conta: contaDaLinha(l),
    }))),
    dividir(previstos.map((l) => {
      const o = l.conta ? origens.get(`${l.conta.lista}:${l.conta.id}`) : { origem: l.origem, centroCustoId: l.centroCustoId ?? null };
      return { m: { tipo: l.tipo, dia: l.dia, valor: l.valor, categoriaId: l.categoriaId ?? null, categoria: l.categoria, centroCustoId: o?.centroCustoId ?? null, linha: "PREVISTO", origem: o?.origem }, conta: l.conta };
    })),
  ]);
  return { extrato: e, realizados, previstos: abertos };
}
/** Só os valores dos centros marcados; a transferência e o saldo inicial, que não têm centro, saem */
export const dosCentros = <T extends { centroCustoId?: string | null; linha: string }>(lista: readonly T[], centros: string[] | null): T[] =>
  centros ? lista.filter((m) => m.linha !== "TRANSFERENCIA" && m.linha !== "SALDO_INICIAL" && centros.includes(m.centroCustoId || SEM_VALOR)) : [...lista];

/**
 * O fluxo mensal do ano da URL (`ano=AAAA`, `contas=`, `ver=`), Parte 4.2. O realizado e o saldo saem do extrato do ano
 * (a mesma conta do diário e do extrato); o previsto, das contas pela data de previsão (sem ela, a de vencimento), só da empresa e das contas
 * escolhidas (a conta da receita ou da despesa; sem ela, "(Em branco)").
 */
export async function fluxoMensalDaEmpresa(empresaId: string, sp: ParamsUrl, agora: Date = new Date(), db: Db = prisma): Promise<FluxoMensalDaEmpresa> {
  const anoAtual = Number(hojeBR(agora).slice(0, 4));
  const ano = anoDoFluxo({ ano: um(sp.ano) }, anoAtual);
  const contasParam = um(sp.contas);
  const centros = listaDaUrl(um(sp.centro));
  const [{ extrato: e, realizados, previstos }, categorias, centrosDb] = await Promise.all([
    movimentosDoMensal(empresaId, ano, contasParam, agora, db),
    categoriasDaEmpresa(empresaId, db),
    db.centroCusto.findMany({ where: { empresaId }, select: { id: true, nome: true, ativo: true }, orderBy: { nome: "asc" } }),
  ]);
  // Ano que ainda não começou: o saldo do extrato em 31/12 já traz o que está em aberto; o realizado é o saldo de hoje
  const saldoAnteriorRealizado = ano > anoAtual ? await saldoDeHoje(empresaId, e.escolhidas, agora, db) : e.saldoAnterior;
  const fluxo = montarFluxoMensal({
    ano, saldoAnterior: centros ? 0 : e.saldoAnterior, saldoAnteriorRealizado: centros ? 0 : saldoAnteriorRealizado, categorias,
    realizados: dosCentros(realizados, centros).map(({ origem: _, linha, ...m }) => ({ ...m, origem: linha })),
    previstos: dosCentros(previstos, centros),
  });
  return {
    ...fluxo, ver: lerVer(um(sp.ver)), contas: e.contas, escolhidas: e.escolhidas, contasParam, anoAtual, centros,
    opcoesCentro: [
      ...centrosDb.filter((c) => c.ativo || centros?.includes(c.id)).map((c) => ({ valor: c.id, rotulo: c.nome })),
      { valor: SEM_VALOR, rotulo: "(Sem centro de custo)" },
    ],
  };
}

async function saldoDeHoje(empresaId: string, escolhidas: ReadonlySet<string>, agora: Date, db: Db) {
  const s = await saldosDaEmpresa(empresaId, agora, db);
  return somaSaldos([...[...s.porConta].filter(([id]) => escolhidas.has(id)).map(([, v]) => v), ...(escolhidas.has(CONTA_EM_BRANCO) ? [s.emBranco] : [])]);
}

export const categoriasDaEmpresa = (empresaId: string, db: Db = prisma): Promise<CategoriaFinanceiraOpcao[]> =>
  db.categoriaFinanceira.findMany({ where: { empresaId }, select: { id: true, nome: true, cor: true, ativo: true, tipo: true, grupo: true, grupoId: true, codigo: true, linhaDre: true, dreGrupoId: true }, orderBy: { nome: "asc" } });

/** Uma conta no previsto, com a conta bancária dela (o filtro de conta) */
export type PrevistoComConta = LancamentoMensal & { contaBancariaId: string | null; /** null = previsão do Pedido de compra (ainda não é conta) */ conta: ContaDoValor | null; /** Só a previsão do Pedido de compra: o pedido e o centro dele (a conta tem os dela, em origensDasContas) */ centroCustoId?: string | null; origem?: OrigemLancamento };

/**
 * O previsto (Parte 4.2 e 4.3): as contas a receber e a pagar com previsão nos dias ("AAAA-MM-DD", inclusivos), pelo
 * valor, pagas ou não, só da empresa. Como no Conta Azul, vale a data de previsão; sem ela, a de vencimento. A cancelada, a perda, a renegociada e o lançamento parcelado ficam fora.
 */
export async function previstosDaEmpresa(empresaId: string, dias: { de: string; ate: string }, db: Db = prisma): Promise<PrevistoComConta[]> {
  return (await lerPrevistos(empresaId, dias, db)).previstos;
}

/** O previsto e as contas de onde ele veio (o mensal usa o centro de custo e a origem delas, sem ler de novo) */
async function lerPrevistos(empresaId: string, dias: { de: string; ate: string }, db: Db) {
  const gte = new Date(`${dias.de}T00:00:00Z`);
  const lt = new Date(new Date(`${dias.ate}T00:00:00Z`).getTime() + 86_400_000);
  const [receber, pagar, compras] = await Promise.all([
    idsDe(db.contaReceber.findMany({
      where: { empresaId, excluidaEm: null, status: { in: [...RECEBER_NO_PREVISTO] }, OR: [{ previsaoRecebimento: { gte, lt } }, { previsaoRecebimento: null, dataVencimento: { gte, lt } }] },
      select: { id: true },
    })).then((ids) => lerContasReceber(empresaId, ids, db)),
    idsDe(db.contaPagar.findMany({
      where: { empresaId, status: { in: [...PAGAR_NO_PREVISTO] }, OR: [{ previsaoPagamento: { gte, lt } }, { previsaoPagamento: null, dataVencimento: { gte, lt } }] },
      select: { id: true },
    })).then((ids) => lerContasPagar(empresaId, ids, db)),
    previsoesDeCompra(empresaId, dias.ate, db),
  ]);
  const previstos: PrevistoComConta[] = [
    ...receber.map((c) => ({
      dia: chaveDiaCivil((c.previsaoRecebimento ?? c.dataVencimento)!), tipo: "ENTRADA" as const, valor: Number(c.valor), categoriaId: c.categoriaId, categoria: c.categoria,
      contaBancariaId: c.contaBancariaId, conta: { lista: "receber" as const, id: c.id },
    })),
    ...pagar.map((c) => ({
      dia: chaveDiaCivil((c.previsaoPagamento ?? c.dataVencimento)!), tipo: "SAIDA" as const, valor: Number(c.valorTotal), categoriaId: c.categoriaId, contaBancariaId: c.contaBancariaId,
      conta: { lista: "pagar" as const, id: c.id },
    })),
    // O Pedido de compra em aberto é previsão até a mercadoria chegar e virar conta a pagar
    ...compras.filter((c) => c.dia >= dias.de).map((c) => ({
      dia: c.dia, tipo: "SAIDA" as const, valor: c.valor, categoriaId: c.categoriaId, contaBancariaId: c.contaBancariaId, conta: null, centroCustoId: c.centroCustoId,
      origem: { lista: "pagar" as const, contaId: "", numero: c.numero, descricao: `Pedido de compra ${c.numero}`, nome: c.fornecedor, href: `/compras/pedidos/${encodeURIComponent(c.pedidoId)}`, valorConta: c.valor },
    })),
  ];
  return { previstos, receber, pagar };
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
  const e = await extratoDaEmpresa(empresaId, params, agora, db, { marcasDepois: true });
  const dias = { de: e.periodo.dias?.de ?? `${mesAtual(agora)}-01`, ate: e.periodo.dias?.ate ?? hojeBR(agora) };
  const [previstos, categorias] = await Promise.all([
    lado === "previsto" ? previstosDaEmpresa(empresaId, dias, db) : Promise.resolve([]),
    categoriasDaEmpresa(empresaId, db),
  ]);
  const lancamentos: LancamentoMensal[] = await dividirPorCategoria<LancamentoMensal & { conta: ContaDoValor | null }>(empresaId, lado === "previsto"
    ? daContas(previstos, e.escolhidas)
    : e.linhas.filter((l) => l.realizada && l.movimentaSaldo && !foraDosTotais(l))
      .map((l) => ({ dia: l.dia, tipo: l.tipo, valor: l.valor, categoriaId: l.categoriaId, categoria: l.categoria, conta: contaDaLinha(l) })), db);
  return { lancamentos, categorias, periodo: e.periodo, dias, lado, contas: e.contas, escolhidas: e.escolhidas, contasParam };
}

export async function analiseCategoriasDaEmpresa(empresaId: string, sp: ParamsUrl, agora: Date = new Date(), db: Db = prisma): Promise<AnaliseDaEmpresa> {
  const { lancamentos, categorias, ...resto } = await lancamentosDaAnalise(empresaId, sp, agora, db);
  return { ...montarAnalise(lancamentos, categorias), ...resto };
}
