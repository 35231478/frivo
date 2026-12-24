/**
 * RELATÓRIOS DO OPERACIONAL › VEÍCULOS: o custo de cada veículo no período, pelas contas a pagar.
 *
 * A soma é a das contas, uma a uma (a cancelada não conta), no mês da competência delas, como na DRE: as dos documentos e
 * das manutenções do veículo (lib/veiculos/despesas-server › idsDasContasDeVeiculo) e as das despesas de campo de
 * combustível, pedágio e estacionamento. A conta de reembolso junta várias despesas: cada uma entra com o valor dela.
 *
 * O veículo da despesa de campo é o gravado nela. A lançada antes desse campo segue o da atividade; sem ela, o do checklist
 * que o colaborador fez antes, no dia; sem checklist no dia, o veículo padrão dele; sem nenhum, fica em "Sem veículo".
 *
 * Os quilômetros por litro saem dos abastecimentos com litros e hodômetro (lib/veiculos/consumo). Sem dois seguidos, null.
 *
 * O que ainda não tem conta (a despesa de campo por aprovar e a manutenção com custo sem conta) fica fora da soma e aparece à parte.
 * Só para quem vê o Financeiro (./acesso).
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, chaveDiaCivil, diaCivilDeChave } from "@/lib/fuso";
import type { Consumo } from "@/lib/veiculos/consumo";
import { consumosDoPeriodo } from "@/lib/veiculos/consumo-server";
import type { RecorteLista } from "./abas";
import type { ContextoRelatorio } from "./contexto";
import { GRUPOS_CUSTO_VEICULO, ROTULO_CUSTO_VEICULO, ROTULO_SEM_VEICULO, SEM_VEICULO, type GrupoCustoVeiculo as GrupoCusto } from "./custo-veiculo";

const GRUPO_DA_CATEGORIA: Record<string, GrupoCusto> = { COMBUSTIVEL: "combustivel", PEDAGIO: "pedagio", ESTACIONAMENTO: "pedagio" };
const CATEGORIAS = Object.keys(GRUPO_DA_CATEGORIA);

export interface LinhaCustoRelatorio {
  id: string; dia: string; veiculoId: string | null; placa: string; grupo: GrupoCusto; descricao: string;
  /** Quem gastou, na despesa de campo */
  colaborador: string | null; contaId: string; conta: string; valor: number;
  /** Só na lista do Combustível: os litros e a leitura do hodômetro do dia; null = não informado */
  litros?: number | null; hodometro?: number | null;
}
export interface CustoDoVeiculo { id: string | null; placa: string; modelo: string; grupos: Record<GrupoCusto, number>; total: number;
  /** Quilômetros rodados no período; null = sem leituras que bastem */
  km: number | null;
  /** Reais por quilômetro */
  porKm: number | null;
  /** O consumo entre abastecimentos com litros e hodômetro; null = não há dois seguidos */
  consumo: Consumo | null;
}
export interface PainelCustos {
  veiculos: CustoDoVeiculo[]; grupos: Record<GrupoCusto, number>; total: number;
  /** Fora da soma, por não ter conta a pagar */
  aprovar: { quantas: number; valor: number }; semConta: { quantas: number; valor: number };
}

const centavos = (v: Prisma.Decimal | number) => Math.round(Number(v) * 100);
const zerados = (): Record<GrupoCusto, number> => ({ combustivel: 0, pedagio: 0, manutencao: 0, documentos: 0 });

/** Os dias do período como instantes à meia-noite UTC (dia civil), o fim já no dia seguinte */
function faixaCivil(dias: ContextoRelatorio["filtros"]["periodo"]["dias"]) {
  const de = diaCivilDeChave(dias?.de), ate = diaCivilDeChave(dias?.ate);
  return de || ate ? { ...(de && { gte: de }), ...(ate && { lt: new Date(ate.getTime() + 86_400_000) }) } : null;
}

/** As contas vivas com a competência no período: a data de competência ou, sem ela, o vencimento */
function contasNoPeriodo(ctx: ContextoRelatorio): Prisma.ContaPagarWhereInput {
  const faixa = faixaCivil(ctx.filtros.periodo.dias);
  return { empresaId: ctx.empresaId, status: { not: "CANCELADO" }, ...(faixa && { OR: [{ dataCompetencia: faixa }, { dataCompetencia: null, dataVencimento: faixa }] }) };
}
const SELECT_CONTA = { id: true, numero: true, descricao: true, valorTotal: true, dataCompetencia: true, dataVencimento: true } as const;
const diaDaConta = (c: { dataCompetencia: Date | null; dataVencimento: Date | null }) => { const d = c.dataCompetencia ?? c.dataVencimento; return d ? chaveDiaCivil(d) : ""; };

/** As contas dos documentos e das manutenções. O documento renovado só aponta para a última: as de antes saem pela placa na descrição */
async function contasDosVeiculos(ctx: ContextoRelatorio, frota: ReadonlyMap<string, { placa: string }>): Promise<Omit<LinhaCustoRelatorio, "placa">[]> {
  const { empresaId } = ctx;
  const ligadas = { veiculo: { empresaId }, contaPagarId: { not: null } } as const;
  const [docs, manutencoes] = await Promise.all([
    prisma.veiculoDocumento.findMany({ where: ligadas, select: { contaPagarId: true, veiculoId: true } }),
    prisma.veiculoManutencao.findMany({ where: ligadas, select: { contaPagarId: true, veiculoId: true } }),
  ]);
  const de = new Map<string, { veiculoId: string; grupo: GrupoCusto }>([
    ...docs.map((d) => [d.contaPagarId!, { veiculoId: d.veiculoId, grupo: "documentos" as const }] as const),
    ...manutencoes.map((m) => [m.contaPagarId!, { veiculoId: m.veiculoId, grupo: "manutencao" as const }] as const),
  ]);
  const contas = await prisma.contaPagar.findMany({
    where: { AND: [contasNoPeriodo(ctx), { OR: [{ id: { in: [...de.keys()] } }, { descricao: { contains: "· veículo " } }] }] }, select: SELECT_CONTA,
  });
  const porPlaca = new Map([...frota].map(([id, v]) => [v.placa, id]));
  return contas.flatMap((c) => {
    const placa = /· veículo (\S+)/.exec(c.descricao)?.[1];
    const dela = de.get(c.id) ?? (placa && porPlaca.has(placa) ? { veiculoId: porPlaca.get(placa)!, grupo: "documentos" as const } : null);
    return dela ? [{ id: c.id, dia: diaDaConta(c), ...dela, descricao: c.descricao, colaborador: null, contaId: c.id, conta: c.numero, valor: centavos(c.valorTotal) }] : [];
  });
}

/** As despesas de campo da frota com conta a pagar, cada uma com o veículo do colaborador naquela hora */
async function despesasDeCampo(ctx: ContextoRelatorio): Promise<Omit<LinhaCustoRelatorio, "placa">[]> {
  const { empresaId } = ctx, conta = contasNoPeriodo(ctx);
  const despesas = await prisma.despesaCampo.findMany({
    where: { empresaId, status: "APROVADA", categoria: { in: CATEGORIAS }, OR: [{ reembolsoConta: conta }, { reembolsoContaId: null, contaPagar: conta }] },
    select: {
      id: true, data: true, categoria: true, descricao: true, valor: true, litros: true, veiculoId: true, tecnicoId: true, lancadaEm: true, tecnico: { select: { nome: true, veiculoId: true } }, atividade: { select: { veiculoId: true } },
      contaPagar: { select: SELECT_CONTA }, reembolsoConta: { select: SELECT_CONTA },
    },
  });
  const semAtividade = despesas.filter((d) => !d.veiculoId && !d.atividade?.veiculoId);
  const dias = semAtividade.map((d) => d.data.getTime());
  const checklists = dias.length ? await prisma.checklistPreenchido.findMany({
    where: {
      empresaId, colaboradorId: { in: [...new Set(semAtividade.map((d) => d.tecnicoId))] }, inativadoEm: null,
      criadoEm: { gte: new Date(dias.reduce((a, b) => Math.min(a, b))), lt: new Date(dias.reduce((a, b) => Math.max(a, b)) + 27 * 3_600_000) },
    },
    orderBy: { criadoEm: "asc" }, select: { colaboradorId: true, veiculoId: true, criadoEm: true },
  }) : [];
  const doDia = new Map<string, { veiculoId: string; criadoEm: Date }[]>();
  for (const c of checklists) {
    const chave = `${c.colaboradorId}|${chaveDiaBR(c.criadoEm)}`;
    const l = doDia.get(chave); if (l) l.push(c); else doDia.set(chave, [c]);
  }
  return despesas.map((d) => {
    const dia = chaveDiaCivil(d.data), feitos = doDia.get(`${d.tecnicoId}|${dia}`) ?? [];
    // A troca de veículo no meio do dia: o do último checklist antes da despesa (lançada noutro dia: o último do dia)
    const antes = d.lancadaEm && chaveDiaBR(d.lancadaEm) === dia ? feitos.filter((c) => c.criadoEm <= d.lancadaEm!) : feitos;
    const c = (d.reembolsoConta ?? d.contaPagar)!, grupo = GRUPO_DA_CATEGORIA[d.categoria];
    return {
      id: d.id, dia, veiculoId: d.veiculoId ?? d.atividade?.veiculoId ?? (antes.at(-1) ?? feitos[0])?.veiculoId ?? d.tecnico.veiculoId ?? null, grupo, descricao: d.descricao || ROTULO_CUSTO_VEICULO[grupo],
      colaborador: d.tecnico.nome, contaId: c.id, conta: c.numero, valor: centavos(d.valor), litros: d.litros === null ? null : Number(d.litros),
    };
  });
}

const lerFrota = async (empresaId: string) => new Map((await prisma.veiculo.findMany({ where: { empresaId }, select: { id: true, placa: true, marca: true, modelo: true } }))
  .map((v) => [v.id, { placa: v.placa, modelo: [v.marca, v.modelo].filter(Boolean).join(" ") }]));

/** As linhas do custo, com o valor em centavos (para a soma fechar) */
async function lerCustos(ctx: ContextoRelatorio, frota: ReadonlyMap<string, { placa: string }>): Promise<LinhaCustoRelatorio[]> {
  const so = ctx.filtros.veiculoId;
  const linhas = (await Promise.all([contasDosVeiculos(ctx, frota), despesasDeCampo(ctx)])).flat();
  return linhas.filter((l) => !so || l.veiculoId === so).map((l) => ({ ...l, placa: (l.veiculoId && frota.get(l.veiculoId)?.placa) || ROTULO_SEM_VEICULO }))
    .sort((a, b) => b.dia.localeCompare(a.dia) || a.placa.localeCompare(b.placa) || a.id.localeCompare(b.id));
}

async function foraDaSoma(ctx: ContextoRelatorio): Promise<Pick<PainelCustos, "aprovar" | "semConta">> {
  const { empresaId, filtros: { veiculoId } } = ctx, faixa = faixaCivil(ctx.filtros.periodo.dias);
  const [aprovar, manutencoes] = await Promise.all([
    prisma.despesaCampo.aggregate({ where: { empresaId, status: "PENDENTE", categoria: { in: CATEGORIAS }, ...(veiculoId && { veiculoId }), ...(faixa && { data: faixa }) }, _count: { _all: true }, _sum: { valor: true } }),
    prisma.veiculoManutencao.findMany({ where: { veiculo: { empresaId }, ...(veiculoId && { veiculoId }), custo: { gt: 0 }, ...(faixa && { dataRealizacao: faixa }) }, select: { custo: true, contaPagarId: true } }),
  ]);
  const vivas = new Set((await prisma.contaPagar.findMany({ where: { empresaId, id: { in: manutencoes.flatMap((m) => m.contaPagarId ?? []) }, status: { not: "CANCELADO" } }, select: { id: true } })).map((c) => c.id));
  const sem = manutencoes.filter((m) => !m.contaPagarId || !vivas.has(m.contaPagarId));
  return {
    aprovar: { quantas: aprovar._count._all, valor: Number(aprovar._sum.valor ?? 0) },
    semConta: { quantas: sem.length, valor: sem.reduce((s, m) => s + centavos(m.custo!), 0) / 100 },
  };
}

/** `rodados`: os quilômetros de cada veículo no período (lib/veiculos/hodometro-server). Com o filtro Colaborador, null: o documento e a manutenção não são de ninguém */
export async function painelCustos(ctx: ContextoRelatorio, rodados: ReadonlyMap<string, number | null> | null): Promise<PainelCustos | null> {
  if (ctx.filtros.tecnicoIds.length || ctx.soTecnicoId) return null;
  const frota = await lerFrota(ctx.empresaId);
  const [linhas, fora, consumos] = await Promise.all([lerCustos(ctx, frota), foraDaSoma(ctx), consumosDoPeriodo(ctx.empresaId, ctx.filtros.periodo.dias, ctx.filtros.veiculoId)]);
  const porVeiculo = new Map<string | null, Record<GrupoCusto, number>>(), geral = zerados();
  for (const l of linhas) {
    const g = porVeiculo.get(l.veiculoId) ?? zerados();
    g[l.grupo] += l.valor; geral[l.grupo] += l.valor;
    porVeiculo.set(l.veiculoId, g);
  }
  const reais = (g: Record<GrupoCusto, number>) => ({ grupos: Object.fromEntries(GRUPOS_CUSTO_VEICULO.map((k) => [k, g[k] / 100])) as Record<GrupoCusto, number>, total: GRUPOS_CUSTO_VEICULO.reduce((s, k) => s + g[k], 0) / 100 });
  const veiculos = [...porVeiculo].map(([id, g]): CustoDoVeiculo => {
    const v = id ? frota.get(id) : null, r = reais(g), km = (id && rodados?.get(id)) || null;
    return { id, placa: v?.placa ?? ROTULO_SEM_VEICULO, modelo: v?.modelo ?? "", ...r, km, porKm: km ? Math.round((r.total / km) * 100) / 100 : null, consumo: (id && consumos.porVeiculo.get(id)) || null };
  }).sort((a, b) => Number(!a.id) - Number(!b.id) || b.total - a.total || a.placa.localeCompare(b.placa));
  return { veiculos, ...reais(geral), ...fora };
}

/** Os lançamentos que formaram o custo: de todos, de um veículo (ou SEM_VEICULO) ou de um grupo */
export async function listaDeCustos(ctx: ContextoRelatorio, r: RecorteLista): Promise<{ todos: LinhaCustoRelatorio[]; valor: number }> {
  if (ctx.filtros.tecnicoIds.length || ctx.soTecnicoId) return { todos: [], valor: 0 };
  const lidas = (await lerCustos(ctx, await lerFrota(ctx.empresaId)))
    .filter((l) => (!r.veiculo || (l.veiculoId ?? SEM_VEICULO) === r.veiculo) && (!r.cat || l.grupo === r.cat));
  const consumos = r.cat === "combustivel" ? await consumosDoPeriodo(ctx.empresaId, ctx.filtros.periodo.dias, ctx.filtros.veiculoId) : null;
  return { todos: lidas.map(({ litros, ...l }) => ({ ...l, valor: l.valor / 100, ...(consumos && { litros: litros ?? null, hodometro: consumos.hodometro.get(`${l.veiculoId}|${l.dia}`) ?? null }) })), valor: lidas.reduce((s, l) => s + l.valor, 0) / 100 };
}
