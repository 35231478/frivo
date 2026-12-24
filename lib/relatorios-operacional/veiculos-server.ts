/**
 * RELATÓRIOS DO OPERACIONAL › VEÍCULOS: quais foram usados no período, em que dias e o tempo percorrido, e as listas.
 *
 * O USO é um dia de um veículo: o dia em que uma atividade com ele foi iniciada ou teve "A caminho" ou "Cheguei", ou em
 * que o colaborador fez o checklist diário dele. O tempo percorrido vai do "A caminho" ao "Cheguei" do mesmo dia; dois
 * deslocamentos ao mesmo tempo no mesmo veículo não contam em dobro. Os quilômetros vêm do hodômetro do checklist diário.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { lerPeriodo } from "@/lib/periodo";
import { lerListaInteira } from "@/lib/exportacao/lista-inteira";
import { quemConta, SELECT_QUEM_CONTA } from "@/lib/equipes/presentes";
import { filtroOrdens, soProprios } from "@/lib/escopo/proprios";
import { somaKm } from "@/lib/veiculos/hodometro";
import { hodometrosDoPeriodo } from "@/lib/veiculos/hodometro-server";
import type { ListaVeiculo, RecorteLista } from "./abas";
import { whereColaboradores } from "./atividades";
import { faixaDoPeriodo, type ContextoRelatorio } from "./contexto";
import { painelCustos, type PainelCustos } from "./veiculos-custo-server";
import { serieDoPeriodo, type SerieGrafico } from "./grafico";
import { diasAnteriores } from "./variacao";

export interface LinhaVeiculoRelatorio { id: string; placa: string; modelo: string; status: string; usado: boolean; dias: number; horas: number;
  /** Quilômetros rodados no período; null = sem leituras que bastem; ausente = o hodômetro ainda não é registrado */
  km?: number | null;
}
export interface PainelVeiculos {
  emUso: number; parados: number; manutencao: number; total: number;
  usos: number; horas: number;
  /** A soma dos quilômetros rodados dos veículos do relatório */
  km?: number | null;
  /** O tempo e os quilômetros dos mesmos dias logo antes do período; null = o período não tem começo ou fim */
  anterior: { horas: number; km: number | null } | null;
  /** Os dias de uso por dia: cada um é um veículo */
  serie: SerieGrafico;
  /** Os usados no período, do mais para o menos usado */
  veiculos: LinhaVeiculoRelatorio[];
  /** O custo por veículo, para quem vê o Financeiro; null = sem acesso, ou com o filtro Colaborador */
  custos?: PainelCustos | null;
}

interface Uso { id: string; veiculoId: string; dia: string; trajetos: [number, number][] }

/** A soma dos intervalos sem contar duas vezes o que se sobrepõe, em horas */
export function horasDosTrajetos(trajetos: readonly [number, number][]): number {
  let ms = 0, fim = -Infinity;
  for (const [a, b] of [...trajetos].sort((x, y) => x[0] - y[0])) {
    if (b > fim) { ms += b - Math.max(a, fim); fim = b; }
  }
  return ms / 3_600_000;
}

/**
 * O que faz o veículo contar como usado, como tabela: uma linha por atividade e dia (com a saída e a chegada, quando houver)
 * e uma por checklist diário. Colunas: a = atividade, t = colaborador do checklist, v = veículo.
 */
async function sinaisDeUso(ctx: ContextoRelatorio): Promise<Prisma.Sql> {
  const { empresaId, filtros: { periodo, veiculoId, tecnicoIds } } = ctx;
  const { gte = null, lt = null } = faixaDoPeriodo(periodo) ?? {}, de = periodo.dias?.de, ate = periodo.dias?.ate;
  const nosDias = (dia: Prisma.Sql) => Prisma.sql`${de ? Prisma.sql`AND ${dia} >= ${de}::date` : Prisma.empty} ${ate ? Prisma.sql`AND ${dia} <= ${ate}::date` : Prisma.empty}`;
  // Quem vê só o que é dele, e o filtro Colaborador: as atividades passam pelo mesmo filtro das outras abas
  let so = Prisma.empty;
  if (tecnicoIds.length || soProprios(ctx.quem, "ordens")) {
    const delas = await lerListaInteira((j) => prisma.atividadeOs.findMany({
      where: { AND: [{ empresaId, veiculoId: veiculoId ?? { not: null }, ordemServico: filtroOrdens(ctx.quem) }, whereColaboradores(tecnicoIds)] }, orderBy: { id: "asc" }, select: { id: true }, ...j,
    }), 5000);
    so = Prisma.sql`AND a.id = ANY(${delas.map((a) => a.id)}::text[])`;
  }
  const atividade = Prisma.sql`a.empresa_id = ${empresaId} AND a.status <> 'CANCELADA' AND o.status <> 'CANCELADA' AND ${veiculoId ? Prisma.sql`a.veiculo_id = ${veiculoId}` : Prisma.sql`a.veiculo_id IS NOT NULL`} ${so}`;
  return Prisma.sql`(
    SELECT a.id AS a, NULL AS t, a.veiculo_id AS v, (a.iniciada_em - interval '3 hours')::date AS dia, NULL::timestamp AS saida, NULL::timestamp AS chegada
    FROM atividades_os a JOIN ordens_servico o ON o.id = a.ordem_servico_id
    WHERE ${atividade} AND a.iniciada_em IS NOT NULL ${gte ? Prisma.sql`AND a.iniciada_em >= ${gte}` : Prisma.empty} ${lt ? Prisma.sql`AND a.iniciada_em < ${lt}` : Prisma.empty}
    UNION ALL
    SELECT a.id, NULL, a.veiculo_id, x.dia, min(x.registrado_em) FILTER (WHERE x.evento = 'A_CAMINHO'), min(x.registrado_em) FILTER (WHERE x.evento = 'CHEGOU')
    FROM atividade_avisos x JOIN atividades_os a ON a.id = x.atividade_id JOIN ordens_servico o ON o.id = a.ordem_servico_id
    WHERE ${atividade} AND x.empresa_id = ${empresaId} ${nosDias(Prisma.sql`x.dia`)}
    GROUP BY a.id, a.veiculo_id, x.dia
    UNION ALL
    SELECT NULL, c.tecnico_id, c.veiculo_id, c.dia, NULL, NULL
    FROM checklist_diario c
    WHERE c.empresa_id = ${empresaId} AND c.situacao = 'FEITO' AND ${veiculoId ? Prisma.sql`c.veiculo_id = ${veiculoId}` : Prisma.sql`c.veiculo_id IS NOT NULL`}
      ${tecnicoIds.length ? Prisma.sql`AND c.tecnico_id = ANY(${tecnicoIds}::text[])` : Prisma.empty} ${nosDias(Prisma.sql`c.dia`)}
    UNION ALL
    -- A troca de veículo no meio do dia: o registro do dia é o do último, e o checklist do primeiro também é uso
    SELECT NULL, c.tecnico_id, p.veiculo_id, c.dia, NULL, NULL
    FROM checklist_diario c JOIN checklist_preenchidos p ON p.empresa_id = c.empresa_id AND p.colaborador_id = c.tecnico_id
      AND p.criado_em >= c.dia + interval '3 hours' AND p.criado_em < c.dia + interval '27 hours' AND p.veiculo_id <> c.veiculo_id AND p.inativado_em IS NULL
    WHERE c.empresa_id = ${empresaId} AND c.situacao = 'FEITO' ${veiculoId ? Prisma.sql`AND p.veiculo_id = ${veiculoId}` : Prisma.empty}
      ${tecnicoIds.length ? Prisma.sql`AND c.tecnico_id = ANY(${tecnicoIds}::text[])` : Prisma.empty} ${nosDias(Prisma.sql`c.dia`)}
  ) AS s`;
}

const EM_MS = (coluna: Prisma.Sql) => Prisma.sql`coalesce(array_agg((extract(epoch FROM ${coluna}) * 1000)::float8 ORDER BY s.saida, s.a) FILTER (WHERE s.chegada > s.saida), '{}')`;

async function lerUsos(ctx: ContextoRelatorio): Promise<Uso[]> {
  const usos = await prisma.$queryRaw<{ v: string; dia: string; saidas: number[]; chegadas: number[] }[]>`
    SELECT s.v, s.dia::text AS dia, ${EM_MS(Prisma.sql`s.saida`)} AS saidas, ${EM_MS(Prisma.sql`s.chegada`)} AS chegadas
    FROM ${await sinaisDeUso(ctx)} GROUP BY s.v, s.dia ORDER BY s.dia DESC, s.v`;
  return usos.map((u) => ({ id: `${u.v}|${u.dia}`, veiculoId: u.v, dia: u.dia, trajetos: u.saidas.map((x, i) => [x, u.chegadas[i]]) }));
}

/** Os veículos da empresa ou, com um colaborador, os que ele usou, o padrão dele e os da equipe. O inativo só entra se foi usado. */
async function lerFrota(ctx: ContextoRelatorio, usos: readonly Uso[]): Promise<LinhaVeiculoRelatorio[]> {
  const { empresaId, filtros: { veiculoId, tecnicoIds } } = ctx;
  const usados = new Map<string, Uso[]>();
  for (const u of usos) { const l = usados.get(u.veiculoId); if (l) l.push(u); else usados.set(u.veiculoId, [u]); }
  const ids = [...usados.keys()];
  const doColaborador: Prisma.VeiculoWhereInput = tecnicoIds.length ? { OR: [
    { id: { in: ids } }, { colaboradoresPadrao: { some: { id: { in: tecnicoIds } } } }, { responsavelId: { in: tecnicoIds } }, { equipe: { OR: [{ liderId: { in: tecnicoIds } }, { membros: { some: { id: { in: tecnicoIds } } } }] } },
  ] } : {};
  const [hodometros, veiculos] = await Promise.all([hodometrosDoPeriodo(empresaId, ctx.filtros.periodo.dias, veiculoId), prisma.veiculo.findMany({
    where: { empresaId, ...(veiculoId && { id: veiculoId }), AND: [{ OR: [{ status: { not: "INATIVO" } }, { id: { in: ids } }] }, doColaborador] },
    select: { id: true, placa: true, marca: true, modelo: true, status: true }, orderBy: [{ placa: "asc" }, { id: "asc" }],
  })]);
  return veiculos.map((v) => {
    const dele = usados.get(v.id) ?? [];
    return { id: v.id, placa: v.placa, modelo: [v.marca, v.modelo].filter(Boolean).join(" "), status: v.status, usado: dele.length > 0, dias: dele.length, horas: dele.reduce((s, u) => s + horasDosTrajetos(u.trajetos), 0), ...(hodometros && { km: hodometros.rodados.get(v.id) ?? null }) };
  });
}

/** Cada veículo está em um cartão só: usado no período ou, sem uso, em manutenção ou parado */
const NO_CARTAO: Record<Exclude<ListaVeiculo, "vei-usos" | "vei-custos">, (v: LinhaVeiculoRelatorio) => boolean> = {
  "vei-uso": (v) => v.usado, "vei-parados": (v) => !v.usado && v.status !== "MANUTENCAO", "vei-manutencao": (v) => !v.usado && v.status === "MANUTENCAO", "vei-todos": () => true,
};

/** O período anterior, com o mesmo veículo e os mesmos colaboradores: só os números da variação */
async function lerAnterior(ctx: ContextoRelatorio): Promise<PainelVeiculos["anterior"]> {
  const dias = diasAnteriores(ctx.filtros.periodo.dias);
  if (!dias) return null;
  const antes: ContextoRelatorio = { ...ctx, filtros: { ...ctx.filtros, periodo: lerPeriodo(dias, ctx.agora) } };
  const usos = await lerUsos(antes);
  const frota = await lerFrota(antes, usos);
  return { horas: usos.reduce((s, u) => s + horasDosTrajetos(u.trajetos), 0), km: somaKm(frota.map((v) => v.km ?? null)) };
}

export async function painelVeiculos(ctx: ContextoRelatorio): Promise<PainelVeiculos> {
  const [usos, anterior] = await Promise.all([lerUsos(ctx), lerAnterior(ctx)]);
  const frota = await lerFrota(ctx, usos);
  const quantos = (l: keyof typeof NO_CARTAO) => frota.filter(NO_CARTAO[l]).length;
  return {
    emUso: quantos("vei-uso"), parados: quantos("vei-parados"), manutencao: quantos("vei-manutencao"), total: frota.length,
    anterior, usos: usos.length, horas: usos.reduce((s, u) => s + horasDosTrajetos(u.trajetos), 0),
    ...(frota.some((v) => v.km !== undefined) && { km: somaKm(frota.map((v) => v.km ?? null)) }),
    serie: serieDoPeriodo(ctx.filtros.periodo.dias, usos.map((u) => u.dia), (is) => is.length),
    veiculos: frota.filter((v) => v.usado).sort((a, b) => b.dias - a.dias || b.horas - a.horas || a.placa.localeCompare(b.placa)),
  };
}

/** A aba, com o custo por veículo para quem vê o Financeiro */
export async function painelVeiculosDaTela(ctx: ContextoRelatorio, veCustos: boolean): Promise<PainelVeiculos> {
  const [painel, custos] = await Promise.all([
    painelVeiculos(ctx), veCustos ? hodometrosDoPeriodo(ctx.empresaId, ctx.filtros.periodo.dias, ctx.filtros.veiculoId).then((h) => painelCustos(ctx, h?.rodados ?? null)) : null,
  ]);
  return { ...painel, custos };
}

/* ───────── as listas ───────── */

export const listaDeVeiculos = async (ctx: ContextoRelatorio, r: RecorteLista): Promise<LinhaVeiculoRelatorio[]> =>
  (await lerFrota(ctx, await lerUsos(ctx))).filter(NO_CARTAO[r.lista as keyof typeof NO_CARTAO]);

export interface LinhaUsoRelatorio { id: string; veiculoId: string; placa: string; modelo: string; dia: string; colaboradores: string[]; ordens: string[]; checklist: boolean; horas: number;
  /** A leitura do hodômetro do dia; ausente = o hodômetro ainda não é registrado */
  hodometro?: number | null;
}

/** Os dias de uso: de todos, de um veículo ou de um ponto do gráfico */
export async function listaDeUsos(ctx: ContextoRelatorio, r: RecorteLista): Promise<{ todos: Uso[]; horas: number; /** Os quilômetros rodados desses veículos no período; ausente no ponto do gráfico e sem o hodômetro */ km?: number | null; detalhar: (l: Uso[]) => Promise<LinhaUsoRelatorio[]> }> {
  const usos = await lerUsos(ctx);
  // O ponto do gráfico é um pedaço do período: os quilômetros são do período inteiro
  const frota = r.em ? [] : (await lerFrota(ctx, usos)).filter((v) => !r.veiculo || v.id === r.veiculo);
  const todos = usos.filter((u) => (!r.veiculo || u.veiculoId === r.veiculo) && (!r.em || u.dia.startsWith(r.em)));
  return { todos, horas: todos.reduce((s, u) => s + horasDosTrajetos(u.trajetos), 0), ...(frota.some((v) => v.km !== undefined) && { km: somaKm(frota.map((v) => v.km ?? null)) }), detalhar: (l) => detalharUsos(ctx, l) };
}

/** Quem usou, em que OS e se houve checklist: lido só para os usos que aparecem */
async function detalharUsos(ctx: ContextoRelatorio, usos: Uso[]): Promise<LinhaUsoRelatorio[]> {
  if (!usos.length) return [];
  const { empresaId } = ctx;
  const dias = usos.map((u) => u.dia).sort(), veiculoIds = [...new Set(usos.map((u) => u.veiculoId))], pedidos = new Set(usos.map((u) => u.id));
  const sinais = (await prisma.$queryRaw<{ a: string | null; t: string | null; v: string; dia: string }[]>`
    SELECT DISTINCT s.a, s.t, s.v, s.dia::text AS dia FROM ${await sinaisDeUso(ctx)}
    WHERE s.v = ANY(${veiculoIds}::text[]) AND s.dia BETWEEN ${dias[0]}::date AND ${dias[dias.length - 1]}::date`).filter((x) => pedidos.has(`${x.v}|${x.dia}`));
  const atividadeIds = [...new Set(sinais.flatMap((x) => x.a ?? []))];
  const atividades = new Map<string, { quem: string[]; os: string }>();
  for (let i = 0; i < atividadeIds.length; i += 5000) {
    for (const a of await prisma.atividadeOs.findMany({ where: { empresaId, id: { in: atividadeIds.slice(i, i + 5000) } }, select: { id: true, ...SELECT_QUEM_CONTA, ordemServico: { select: { numero: true, chamadoNumero: true } } } })) {
      atividades.set(a.id, { quem: quemConta(a), os: a.ordemServico.chamadoNumero ?? a.ordemServico.numero });
    }
  }
  const doUso = new Map(usos.map((u) => [u.id, { quem: new Set<string>(), ordens: new Set<string>(), checklist: false }]));
  for (const x of sinais) {
    const u = doUso.get(`${x.v}|${x.dia}`)!, a = x.a ? atividades.get(x.a) : null;
    if (x.t) { u.quem.add(x.t); u.checklist = true; }
    if (a) { a.quem.forEach((t) => u.quem.add(t)); u.ordens.add(a.os); }
  }
  const [hodometros, veiculos, tecnicos] = await Promise.all([
    hodometrosDoPeriodo(empresaId, { de: dias[0], ate: dias[dias.length - 1] }, veiculoIds.length === 1 ? veiculoIds[0] : null),
    prisma.veiculo.findMany({ where: { empresaId, id: { in: veiculoIds } }, select: { id: true, placa: true, marca: true, modelo: true } }),
    prisma.tecnico.findMany({ where: { empresaId, id: { in: [...new Set([...doUso.values()].flatMap((u) => [...u.quem]))] } }, select: { id: true, nome: true } }),
  ]);
  const v = new Map(veiculos.map((x) => [x.id, x])), t = new Map(tecnicos.map((x) => [x.id, x.nome]));
  return usos.map((u) => {
    const x = v.get(u.veiculoId), d = doUso.get(u.id)!;
    return {
      id: u.id, veiculoId: u.veiculoId, placa: x?.placa ?? "", modelo: [x?.marca, x?.modelo].filter(Boolean).join(" "), dia: u.dia, checklist: d.checklist, horas: horasDosTrajetos(u.trajetos), ...(hodometros && { hodometro: hodometros.doDia.get(u.id) ?? null }),
      colaboradores: [...d.quem].flatMap((id) => t.get(id) ?? []).sort((a, b) => a.localeCompare(b, "pt-BR")), ordens: [...d.ordens].sort(),
    };
  });
}
