/**
 * RELATÓRIOS DO OPERACIONAL › VEÍCULOS: quais foram usados no período, em que dias e o tempo percorrido, e as listas.
 *
 * O USO é um dia de um veículo: o dia em que uma atividade com ele foi iniciada ou teve "A caminho" ou "Cheguei", ou em
 * que o colaborador fez o checklist diário dele. O tempo percorrido vai do "A caminho" ao "Cheguei" do mesmo dia; dois
 * deslocamentos ao mesmo tempo no mesmo veículo não contam em dobro. O sistema não registra os quilômetros de cada uso.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, chaveDiaCivil } from "@/lib/fuso";
import { lerListaInteira } from "@/lib/exportacao/lista-inteira";
import { quemConta, SELECT_QUEM_CONTA } from "@/lib/equipes/presentes";
import { filtroOrdens } from "@/lib/escopo/proprios";
import type { ListaVeiculo, RecorteLista } from "./abas";
import { whereColaborador } from "./atividades";
import { diasDoPeriodo, faixaDoPeriodo, type ContextoRelatorio } from "./contexto";
import { serieDoPeriodo, type SerieGrafico } from "./grafico";

export interface LinhaVeiculoRelatorio { id: string; placa: string; modelo: string; status: string; usado: boolean; dias: number; horas: number }
export interface PainelVeiculos {
  emUso: number; parados: number; manutencao: number; total: number;
  usos: number; horas: number;
  /** Os dias de uso por dia: cada um é um veículo */
  serie: SerieGrafico;
  /** Os usados no período, do mais para o menos usado */
  veiculos: LinhaVeiculoRelatorio[];
}

interface Uso { id: string; veiculoId: string; dia: string; atividadeIds: Set<string>; tecnicoIds: Set<string>; checklist: boolean; trajetos: [number, number][] }

/** A soma dos intervalos sem contar duas vezes o que se sobrepõe, em horas */
export function horasDosTrajetos(trajetos: readonly [number, number][]): number {
  let ms = 0, fim = -Infinity;
  for (const [a, b] of [...trajetos].sort((x, y) => x[0] - y[0])) {
    if (b > fim) { ms += b - Math.max(a, fim); fim = b; }
  }
  return ms / 3_600_000;
}

async function lerUsos(ctx: ContextoRelatorio): Promise<Uso[]> {
  const { empresaId, filtros: f } = ctx;
  const faixa = faixaDoPeriodo(f.periodo), dias = diasDoPeriodo(ctx);
  const veiculo = f.veiculoId ?? { not: null };
  const [atividades, checklists] = await Promise.all([
    lerListaInteira((j) => prisma.atividadeOs.findMany({
      where: {
        empresaId, veiculoId: veiculo, status: { not: "CANCELADA" }, ordemServico: { AND: [{ status: { not: "CANCELADA" } }, filtroOrdens(ctx.quem)] },
        AND: [
          { OR: [{ iniciadaEm: faixa ?? { not: null } }, { avisosCliente: { some: { ...(dias && { dia: dias }) } } }] },
          f.tecnicoId ? whereColaborador(f.tecnicoId) : {},
        ],
      },
      orderBy: { id: "asc" },
      select: { id: true, veiculoId: true, iniciadaEm: true, ...SELECT_QUEM_CONTA, avisosCliente: { where: { ...(dias && { dia: dias }) }, select: { evento: true, dia: true, registradoEm: true } } }, ...j,
    }), 5000),
    lerListaInteira((j) => prisma.checklistDiario.findMany({
      where: { empresaId, situacao: "FEITO", veiculoId: veiculo, ...(dias && { dia: dias }), ...(f.tecnicoId && { tecnicoId: f.tecnicoId }) },
      orderBy: { id: "asc" }, select: { veiculoId: true, dia: true, tecnicoId: true }, ...j,
    }), 5000),
  ]);
  const usos = new Map<string, Uso>();
  const usoDe = (veiculoId: string, dia: string): Uso => {
    const id = `${veiculoId}|${dia}`;
    const u = usos.get(id) ?? { id, veiculoId, dia, atividadeIds: new Set<string>(), tecnicoIds: new Set<string>(), checklist: false, trajetos: [] };
    usos.set(id, u);
    return u;
  };
  for (const a of atividades) {
    const contar = (dia: string) => { const u = usoDe(a.veiculoId!, dia); u.atividadeIds.add(a.id); for (const t of quemConta(a)) u.tecnicoIds.add(t); return u; };
    if (a.iniciadaEm && (!faixa?.gte || a.iniciadaEm >= faixa.gte) && (!faixa?.lt || a.iniciadaEm < faixa.lt)) contar(chaveDiaBR(a.iniciadaEm));
    const saidas = new Map(a.avisosCliente.filter((x) => x.evento === "A_CAMINHO").map((x) => [chaveDiaCivil(x.dia), x.registradoEm.getTime()]));
    for (const x of a.avisosCliente) {
      const dia = chaveDiaCivil(x.dia), u = contar(dia), saida = saidas.get(dia), chegada = x.registradoEm.getTime();
      if (x.evento === "CHEGOU" && saida !== undefined && chegada > saida) u.trajetos.push([saida, chegada]);
    }
  }
  for (const c of checklists) { const u = usoDe(c.veiculoId!, chaveDiaCivil(c.dia)); u.checklist = true; u.tecnicoIds.add(c.tecnicoId); }
  return [...usos.values()].sort((a, b) => b.dia.localeCompare(a.dia) || a.veiculoId.localeCompare(b.veiculoId));
}

/** Os veículos da empresa ou, com um colaborador, os que ele usou, o padrão dele e os da equipe. O inativo só entra se foi usado. */
async function lerFrota(ctx: ContextoRelatorio, usos: readonly Uso[]): Promise<LinhaVeiculoRelatorio[]> {
  const { empresaId, filtros: { veiculoId, tecnicoId } } = ctx;
  const usados = new Map<string, Uso[]>();
  for (const u of usos) { const l = usados.get(u.veiculoId); if (l) l.push(u); else usados.set(u.veiculoId, [u]); }
  const ids = [...usados.keys()];
  const doColaborador: Prisma.VeiculoWhereInput = tecnicoId ? { OR: [
    { id: { in: ids } }, { colaboradoresPadrao: { some: { id: tecnicoId } } }, { responsavelId: tecnicoId }, { equipe: { OR: [{ liderId: tecnicoId }, { membros: { some: { id: tecnicoId } } }] } },
  ] } : {};
  const veiculos = await prisma.veiculo.findMany({
    where: { empresaId, ...(veiculoId && { id: veiculoId }), AND: [{ OR: [{ status: { not: "INATIVO" } }, { id: { in: ids } }] }, doColaborador] },
    select: { id: true, placa: true, marca: true, modelo: true, status: true }, orderBy: [{ placa: "asc" }, { id: "asc" }],
  });
  return veiculos.map((v) => {
    const dele = usados.get(v.id) ?? [];
    return { id: v.id, placa: v.placa, modelo: [v.marca, v.modelo].filter(Boolean).join(" "), status: v.status, usado: dele.length > 0, dias: dele.length, horas: dele.reduce((s, u) => s + horasDosTrajetos(u.trajetos), 0) };
  });
}

/** Cada veículo está em um cartão só: usado no período ou, sem uso, em manutenção ou parado */
const NO_CARTAO: Record<Exclude<ListaVeiculo, "vei-usos">, (v: LinhaVeiculoRelatorio) => boolean> = {
  "vei-uso": (v) => v.usado, "vei-parados": (v) => !v.usado && v.status !== "MANUTENCAO", "vei-manutencao": (v) => !v.usado && v.status === "MANUTENCAO", "vei-todos": () => true,
};

export async function painelVeiculos(ctx: ContextoRelatorio): Promise<PainelVeiculos> {
  const usos = await lerUsos(ctx);
  const frota = await lerFrota(ctx, usos);
  const quantos = (l: keyof typeof NO_CARTAO) => frota.filter(NO_CARTAO[l]).length;
  return {
    emUso: quantos("vei-uso"), parados: quantos("vei-parados"), manutencao: quantos("vei-manutencao"), total: frota.length,
    usos: usos.length, horas: usos.reduce((s, u) => s + horasDosTrajetos(u.trajetos), 0),
    serie: serieDoPeriodo(ctx.filtros.periodo.dias, usos.map((u) => u.dia), (is) => is.length),
    veiculos: frota.filter((v) => v.usado).sort((a, b) => b.dias - a.dias || b.horas - a.horas || a.placa.localeCompare(b.placa)),
  };
}

/* ───────── as listas ───────── */

export const listaDeVeiculos = async (ctx: ContextoRelatorio, r: RecorteLista): Promise<LinhaVeiculoRelatorio[]> =>
  (await lerFrota(ctx, await lerUsos(ctx))).filter(NO_CARTAO[r.lista as keyof typeof NO_CARTAO]);

export interface LinhaUsoRelatorio { id: string; veiculoId: string; placa: string; modelo: string; dia: string; colaboradores: string[]; ordens: string[]; checklist: boolean; horas: number }

/** Os dias de uso: de todos, de um veículo ou de um ponto do gráfico */
export async function listaDeUsos(ctx: ContextoRelatorio, r: RecorteLista): Promise<{ todos: Uso[]; horas: number; detalhar: (l: Uso[]) => Promise<LinhaUsoRelatorio[]> }> {
  const todos = (await lerUsos(ctx)).filter((u) => (!r.veiculo || u.veiculoId === r.veiculo) && (!r.em || u.dia.startsWith(r.em)));
  return { todos, horas: todos.reduce((s, u) => s + horasDosTrajetos(u.trajetos), 0), detalhar: (l) => detalharUsos(ctx.empresaId, l) };
}

async function detalharUsos(empresaId: string, usos: Uso[]): Promise<LinhaUsoRelatorio[]> {
  const atividadeIds = [...new Set(usos.flatMap((u) => [...u.atividadeIds]))];
  const numeros = new Map<string, string>();
  const [veiculos, tecnicos] = await Promise.all([
    prisma.veiculo.findMany({ where: { empresaId, id: { in: [...new Set(usos.map((u) => u.veiculoId))] } }, select: { id: true, placa: true, marca: true, modelo: true } }),
    prisma.tecnico.findMany({ where: { empresaId, id: { in: [...new Set(usos.flatMap((u) => [...u.tecnicoIds]))] } }, select: { id: true, nome: true } }),
    (async () => {
      for (let i = 0; i < atividadeIds.length; i += 5000) {
        for (const a of await prisma.atividadeOs.findMany({ where: { empresaId, id: { in: atividadeIds.slice(i, i + 5000) } }, select: { id: true, ordemServico: { select: { numero: true, chamadoNumero: true } } } })) numeros.set(a.id, a.ordemServico.chamadoNumero ?? a.ordemServico.numero);
      }
    })(),
  ]);
  const v = new Map(veiculos.map((x) => [x.id, x])), t = new Map(tecnicos.map((x) => [x.id, x.nome]));
  return usos.map((u) => {
    const x = v.get(u.veiculoId);
    return {
      id: u.id, veiculoId: u.veiculoId, placa: x?.placa ?? "", modelo: [x?.marca, x?.modelo].filter(Boolean).join(" "), dia: u.dia, checklist: u.checklist, horas: horasDosTrajetos(u.trajetos),
      colaboradores: [...u.tecnicoIds].flatMap((id) => t.get(id) ?? []).sort((a, b) => a.localeCompare(b, "pt-BR")), ordens: [...new Set([...u.atividadeIds].flatMap((id) => numeros.get(id) ?? []))].sort(),
    };
  });
}
