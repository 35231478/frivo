/**
 * RELATÓRIOS DO OPERACIONAL: as leituras das abas Atividades, Avaliações e Colaboradores e a lista que cada número abre.
 *
 * Nenhuma conta nova para número que já existe:
 *  - a avaliação é a do Desempenho (lib/os/aceite-server › osAvaliadas, agruparPorTecnico): a nota do aceite do cliente,
 *    pela data da confirmação, uma vez por OS para cada técnico que a executou;
 *  - o tempo é o da OS e do app (sem as pausas; começa depois do deslocamento): o da atividade em lib/pausas/regras; o de
 *    cada pessoa em lib/projetos/horas-simultaneas-server, o mesmo do Desempenho, sem dobrar OS simultâneas;
 *  - quem conta na atividade é quem estava (lib/equipes/presentes).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, diaCivilDeChave } from "@/lib/fuso";
import { janela, paginaValida } from "@/lib/listagem";
import { lerListaInteira } from "@/lib/exportacao/lista-inteira";
import { agruparPorTecnico, osAvaliadas, type OsAvaliada } from "@/lib/os/aceite-server";
import { fotosDosColaboradores } from "@/lib/colaborador/foto-server";
import { horasSemDobra } from "@/lib/projetos/horas-simultaneas-server";
import { quemConta, SELECT_QUEM_CONTA } from "@/lib/equipes/presentes";
import type { LinhaCumprimento, PrazoRelatado, ResumoCumprimento } from "@/lib/prazos/cumprimento";
import { tempoDeExecucaoMs } from "@/lib/pausas/regras";
import { CARTOES_ATIVIDADES, ehListaDespesa, ehListaOrcamento, ehListaOs, ehListaVeiculo, SEM_TIPO, type CartaoAtividades, type RecorteLista } from "./abas";
import { faixaCortada, situacaoNoRelatorio, whereCartao, whereColaborador, whereColaboradores, wherePeriodo, type Faixa, type SituacaoRelatorio } from "./atividades";
import { listaDeRetornos, listaDoPmoc, type LinhaPmocRelatorio, type LinhaRetornoRelatorio } from "./climatizacao-server";
import { faixaDoPeriodo, whereLocal, whereOs, whereTipo, whereTipos, type ContextoRelatorio } from "./contexto";
import { listaDeDespesas, type LinhaDespesaRelatorio } from "./despesas-server";
import { listaDeFormularios, type LinhaFormulario } from "./formularios-server";
import { serieDoPeriodo, type SerieGrafico } from "./grafico";
import { tiposPorNome } from "./tipos-mesmo-nome-server";
import { listaDeOrcamentos, type LinhaOrcamentoRelatorio, type ValoresOrcamento } from "./orcamentos-server";
import { detalharOrdens, listaDeOrdens, type LinhaOsRelatorio } from "./ordens-server";
import { listaDePrazos } from "./prazos-server";
import { listaDeCustos, type LinhaCustoRelatorio } from "./veiculos-custo-server";
import { listaDeUsos, listaDeVeiculos, type LinhaUsoRelatorio, type LinhaVeiculoRelatorio } from "./veiculos-server";

/* ───────── os filtros da tela ───────── */

/** Uma lista de atividades com todos os filtros da tela: o que o cartão conta é o que a lista mostra */
export function whereAtividadesRelatorio(ctx: ContextoRelatorio, r: Pick<RecorteLista, "lista" | "em" | "tipo" | "colab" | "local">): Prisma.AtividadeOsWhereInput {
  const faixa = faixaCortada(r.em, faixaDoPeriodo(ctx.filtros.periodo));
  return {
    AND: [
      { empresaId: ctx.empresaId, ordemServico: whereOs(ctx) },
      whereTipos(ctx.filtros.tipoOsIds), whereTipo(r.tipo),
      whereColaboradores(ctx.filtros.tecnicoIds),
      r.colab ? whereColaborador(r.colab) : {},
      whereLocal(r.local ?? null),
      r.lista === "periodo" ? wherePeriodo(faixa, ctx.agora) : whereCartao(r.lista as CartaoAtividades, faixa, ctx.agora),
    ],
  };
}

/** As OS avaliadas da tela. O tipo e o colaborador são os de uma atividade concluída da OS (é ela que leva a nota). */
export async function avaliadasDaTela(ctx: ContextoRelatorio): Promise<OsAvaliada[]> {
  const { periodo, tecnicoIds, tipoOsIds } = ctx.filtros;
  const atividade: Prisma.AtividadeOsWhereInput[] = [
    ...(tipoOsIds.length ? [whereTipos(tipoOsIds)] : []),
    ...(tecnicoIds.length ? [whereColaboradores(tecnicoIds)] : []),
  ];
  return osAvaliadas(ctx.empresaId, { de: periodo.gte ?? undefined, ate: periodo.lt ?? undefined }, {
    AND: [whereOs(ctx), ...(atividade.length ? [{ atividades: { some: { AND: [{ status: "CONCLUIDA" as const }, ...atividade] } } }] : [])],
  });
}

/* ───────── os gráficos ───────── */

export type { PontoGrafico, SerieGrafico } from "./grafico";

const serie = (ctx: ContextoRelatorio, dias: string[], valorDe: (indices: number[]) => number | null): SerieGrafico => serieDoPeriodo(ctx.filtros.periodo.dias, dias, valorDe);

/** 4,666… → 4,67 (as duas casas do Desempenho) */
export const media = (notas: readonly number[]): number | null => (notas.length ? Math.round((notas.reduce((s, n) => s + n, 0) / notas.length) * 100) / 100 : null);

const serieDaMedia = (ctx: ContextoRelatorio, avaliadas: OsAvaliada[]): SerieGrafico => {
  const comData = avaliadas.filter((a) => a.confirmadoEm);
  return serie(ctx, comData.map((a) => chaveDiaBR(a.confirmadoEm!)), (is) => media(is.map((i) => comData[i].avaliacao)));
};

/* ───────── Atividades ───────── */

export interface PainelAtividades {
  cartoes: Record<CartaoAtividades, number>;
  /** As concluídas por dia (ou por mês) */
  concluidas: SerieGrafico;
  /** Todas as do período, por tipo de OS, da maior para a menor; id SEM_TIPO = sem tipo */
  porTipo: { id: string; nome: string; quantas: number }[];
  media: SerieGrafico;
  mediaGeral: number | null;
  avaliacoes: number;
}

export async function painelAtividades(ctx: ContextoRelatorio): Promise<PainelAtividades> {
  const onde = (lista: RecorteLista["lista"]) => whereAtividadesRelatorio(ctx, { lista, em: null, tipo: null, colab: null });
  const [contagens, concluidas, avaliadas] = await Promise.all([
    // Cada cartão já vem por tipo de OS: a mesma leitura dá o cartão e a parte dele na distribuição
    Promise.all(CARTOES_ATIVIDADES.map((c) => prisma.atividadeOs.groupBy({ by: ["tipoOsId"], where: onde(c), _count: { _all: true } }))),
    lerListaInteira((j) => prisma.atividadeOs.findMany({ where: onde("concluidas"), select: { concluidaEm: true }, orderBy: { id: "asc" }, ...j }), 20_000),
    avaliadasDaTela(ctx),
  ]);
  const nomes = await tiposPorNome(ctx.empresaId);
  const cartoes = {} as Record<CartaoAtividades, number>;
  const tipos = new Map<string | null, number>();
  CARTOES_ATIVIDADES.forEach((c, i) => {
    cartoes[c] = 0;
    for (const { tipoOsId, _count: { _all: n } } of contagens[i]) {
      cartoes[c] += n;
      const tipo = tipoOsId && nomes.chaveDe(tipoOsId);
      if (c !== "pendentes") tipos.set(tipo, (tipos.get(tipo) ?? 0) + n);
    }
  });
  return {
    cartoes,
    concluidas: serie(ctx, concluidas.flatMap((a) => (a.concluidaEm ? [chaveDiaBR(a.concluidaEm)] : [])), (is) => is.length),
    porTipo: [...tipos].map(([id, quantas]) => ({ id: id ?? SEM_TIPO, nome: id ? nomes.nomeDe(id) ?? "Tipo excluído" : "Sem tipo", quantas }))
      .sort((a, b) => b.quantas - a.quantas || a.nome.localeCompare(b.nome, "pt-BR")),
    media: serieDaMedia(ctx, avaliadas), mediaGeral: media(avaliadas.map((a) => a.avaliacao)), avaliacoes: avaliadas.length,
  };
}

/* ───────── Avaliações ───────── */

export interface LinhaAvaliacao {
  osId: string; numero: string; cliente: string; nota: number; comentario: string | null; ressalva: string | null;
  colaboradores: string[]; confirmadoEm: string | null;
}
export interface PainelAvaliacoes {
  media: number | null; total: number; porNota: Record<number, number>; serie: SerieGrafico;
  melhores: LinhaAvaliacao[]; piores: LinhaAvaliacao[];
}
/** Quantas aparecem em "Melhores" e em "Piores"; a lista completa abre pelo total */
export const MAX_DESTAQUES = 10;

const maisNova = (a: OsAvaliada, b: OsAvaliada) => (b.confirmadoEm?.getTime() ?? 0) - (a.confirmadoEm?.getTime() ?? 0) || a.ordemServicoId.localeCompare(b.ordemServicoId);

async function detalharAvaliacoes(empresaId: string, avaliadas: OsAvaliada[]): Promise<LinhaAvaliacao[]> {
  if (!avaliadas.length) return [];
  const ids = [...new Set(avaliadas.map((a) => a.ordemServicoId))];
  const os: Record<string, { numero: string; chamadoNumero: string | null; cliente: { nome: string; nomeFantasia: string | null }; aceite: { avaliacaoComentario: string | null; ressalva: string | null } | null }> = {};
  // Em lotes: o Exportar de um ano passa do limite de parâmetros de uma consulta só
  for (let i = 0; i < ids.length; i += 5000) {
    for (const o of await prisma.ordemServico.findMany({
      where: { empresaId, id: { in: ids.slice(i, i + 5000) } },
      select: { id: true, numero: true, chamadoNumero: true, cliente: { select: { nome: true, nomeFantasia: true } }, aceite: { select: { avaliacaoComentario: true, ressalva: true } } },
    })) os[o.id] = o;
  }
  return avaliadas.map((a) => {
    const o = os[a.ordemServicoId];
    return {
      osId: a.ordemServicoId, numero: o.chamadoNumero ?? o.numero, cliente: o.cliente.nomeFantasia || o.cliente.nome, nota: a.avaliacao,
      comentario: o.aceite?.avaliacaoComentario?.trim() || null, ressalva: o.aceite?.ressalva?.trim() || null,
      colaboradores: a.executores.map((e) => e.nome), confirmadoEm: a.confirmadoEm?.toISOString() ?? null,
    };
  });
}

export async function painelAvaliacoes(ctx: ContextoRelatorio): Promise<PainelAvaliacoes> {
  const avaliadas = await avaliadasDaTela(ctx);
  // Melhores: a nota 5 em cima; piores: a 1. No empate, a mais nova
  const melhores = [...avaliadas].sort((a, b) => b.avaliacao - a.avaliacao || maisNova(a, b)).slice(0, MAX_DESTAQUES);
  const piores = [...avaliadas].sort((a, b) => a.avaliacao - b.avaliacao || maisNova(a, b)).slice(0, MAX_DESTAQUES);
  const [m, p] = await Promise.all([detalharAvaliacoes(ctx.empresaId, melhores), detalharAvaliacoes(ctx.empresaId, piores)]);
  return {
    media: media(avaliadas.map((a) => a.avaliacao)), total: avaliadas.length,
    porNota: Object.fromEntries([1, 2, 3, 4, 5].map((n) => [n, avaliadas.filter((a) => a.avaliacao === n).length])),
    serie: serieDaMedia(ctx, avaliadas), melhores: m, piores: p,
  };
}

/* ───────── Colaboradores ───────── */

export interface LinhaColaborador { id: string; nome: string; foto: string | null; media: number | null; avaliacoes: number; atividades: number; /** As OS dessas atividades, sem repetir */ ordens: number; horas: number }
export interface PainelColaboradores {
  linhas: LinhaColaborador[];
  /** Os três destaques do alto (null = ninguém no período) */
  melhorAvaliado: LinhaColaborador | null; maisAtividades: LinhaColaborador | null; maisTempo: LinhaColaborador | null;
}

const SELECT_HORAS = { id: true, ordemServicoId: true, iniciadaEm: true, concluidaEm: true, ...SELECT_QUEM_CONTA, pausas: { select: { inicio: true, fim: true, motivo: true } } } as const;

/** As concluídas da tela, com quem estava e as horas de cada pessoa (`atividadeId|tecnicoId`) */
async function concluidasComHoras(ctx: ContextoRelatorio, colab: string | null) {
  const where = whereAtividadesRelatorio(ctx, { lista: "concluidas", em: null, tipo: null, colab });
  const atividades = await lerListaInteira((j) => prisma.atividadeOs.findMany({ where, select: SELECT_HORAS, orderBy: { id: "asc" }, ...j }), 20_000);
  return { atividades, horas: await horasSemDobra(prisma, ctx.empresaId, atividades) };
}

export async function painelColaboradores(ctx: ContextoRelatorio): Promise<PainelColaboradores> {
  const [{ atividades, horas }, avaliadas] = await Promise.all([concluidasComHoras(ctx, null), avaliadasDaTela(ctx)]);
  const so = ctx.filtros.tecnicoIds;
  const linhas = new Map<string, LinhaColaborador>();
  const linha = (id: string) => {
    let l = linhas.get(id);
    if (!l) linhas.set(id, (l = { id, nome: "", foto: null, media: null, avaliacoes: 0, atividades: 0, ordens: 0, horas: 0 }));
    return l;
  };
  const ordens = new Map<string, Set<string>>();
  for (const a of atividades) for (const t of quemConta(a)) {
    if (so.length && !so.includes(t)) continue;
    const l = linha(t);
    l.atividades++;
    ordens.set(t, (ordens.get(t) ?? new Set()).add(a.ordemServicoId));
    l.ordens = ordens.get(t)!.size;
    l.horas += horas.get(`${a.id}|${t}`) ?? 0;
  }
  for (const t of agruparPorTecnico(avaliadas)) if (!so.length || so.includes(t.tecnicoId)) Object.assign(linha(t.tecnicoId), { media: t.media, avaliacoes: t.avaliacoes });
  const ids = [...linhas.keys()];
  const [tecnicos, fotos] = await Promise.all([
    prisma.tecnico.findMany({ where: { empresaId: ctx.empresaId, id: { in: ids } }, select: { id: true, nome: true } }),
    fotosDosColaboradores(ids),
  ]);
  for (const t of tecnicos) Object.assign(linhas.get(t.id)!, { nome: t.nome, foto: fotos.get(t.id) ?? null });
  const todas = [...linhas.values()].filter((l) => l.nome).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const maior = (nota: (l: LinhaColaborador) => number, desempate: (l: LinhaColaborador) => number) =>
    todas.reduce<LinhaColaborador | null>((m, l) => (nota(l) > 0 && (!m || nota(l) > nota(m) || (nota(l) === nota(m) && desempate(l) > desempate(m))) ? l : m), null);
  return {
    linhas: todas,
    melhorAvaliado: maior((l) => l.media ?? 0, (l) => l.avaliacoes),
    maisAtividades: maior((l) => l.atividades, (l) => l.horas),
    maisTempo: maior((l) => l.horas, (l) => l.atividades),
  };
}

/* ───────── a lista que o número abre ───────── */

export interface LinhaAtividadeRelatorio {
  id: string; osId: string; numero: string; cliente: string; local: string | null; titulo: string; tipo: string | null;
  colaboradores: string[]; situacao: SituacaoRelatorio;
  /** O dia que põe a atividade no período (a conclusão, o início ou o agendamento) */
  quando: string | null; semHora: boolean;
  /** As horas (a concluída): as da pessoa, na lista de um colaborador; senão, as da atividade, sem as pausas */
  horas: number | null;
}

export type ListaDoNumero = { pagina: number; total: number } & (
  | { tipo: "atividades"; linhas: LinhaAtividadeRelatorio[]; horas: number | null }
  | { tipo: "avaliacoes"; linhas: LinhaAvaliacao[]; media: number | null }
  | { tipo: "formularios"; linhas: LinhaFormulario[]; /** A pergunta da lista: a coluna Resposta */ pergunta: string | null; pontos: number | null; maximo: number | null }
  | { tipo: "ordens"; linhas: LinhaOsRelatorio[] }
  | { tipo: "orcamentos"; linhas: LinhaOrcamentoRelatorio[]; valores: ValoresOrcamento }
  | { tipo: "prazos"; linhas: LinhaCumprimento[]; prazo: PrazoRelatado | null; resumo: ResumoCumprimento }
  | { tipo: "veiculos"; linhas: LinhaVeiculoRelatorio[] }
  | { tipo: "usos"; linhas: LinhaUsoRelatorio[]; horas: number; km?: number | null }
  | { tipo: "custos"; linhas: LinhaCustoRelatorio[]; valor: number }
  | { tipo: "despesas"; linhas: LinhaDespesaRelatorio[]; valor: number }
  | { tipo: "pmoc"; linhas: LinhaPmocRelatorio[] }
  | { tipo: "retornos"; linhas: LinhaRetornoRelatorio[] }
  | { tipo: "garantias"; linhas: LinhaRetornoRelatorio[] }
);

const selectLinha = (agora: Date) => ({
  id: true, titulo: true, status: true, dataAgendada: true, semHorario: true, iniciadaEm: true, concluidaEm: true,
  tipoOs: { select: { nome: true } }, tecnico: { select: { nome: true } },
  tecnicosEquipe: { select: { tecnicoId: true, tecnico: { select: { nome: true } } }, orderBy: { criadoEm: "asc" as const } },
  tecnicoId: true, presentesEm: true, presentes: { select: { tecnicoId: true } },
  pausas: { select: { inicio: true, fim: true, impedimento: true } },
  avisosCliente: { where: { dia: diaCivilDeChave(chaveDiaBR(agora))! }, select: { evento: true, registradoEm: true } },
  ordemServico: { select: { id: true, numero: true, chamadoNumero: true, status: true, cliente: { select: { nome: true, nomeFantasia: true } }, unidade: { select: { nome: true } } } },
}) satisfies Prisma.AtividadeOsSelect;
type AtividadeLida = Prisma.AtividadeOsGetPayload<{ select: ReturnType<typeof selectLinha> }>;

function linhaDaLista(a: AtividadeLida, agora: Date): LinhaAtividadeRelatorio {
  const os = a.ordemServico;
  const nomes = new Map([...(a.tecnicoId && a.tecnico ? [[a.tecnicoId, a.tecnico.nome] as const] : []), ...a.tecnicosEquipe.map((t) => [t.tecnicoId, t.tecnico.nome] as const)]);
  const situacao = situacaoNoRelatorio({
    status: a.status, temExecutor: nomes.size > 0, avisosCliente: a.avisosCliente, pausasAbertas: a.pausas.filter((p) => !p.fim), osCancelada: os.status === "CANCELADA",
  }, agora);
  const concluida = situacao === "CONCLUIDA";
  const comecou = situacao === "EM_ANDAMENTO" || situacao === "PAUSADA" || situacao === "IMPEDIDA";
  const quando = concluida ? a.concluidaEm : comecou ? a.iniciadaEm ?? a.dataAgendada : a.dataAgendada;
  return {
    id: a.id, osId: os.id, numero: os.chamadoNumero ?? os.numero, cliente: os.cliente.nomeFantasia || os.cliente.nome, local: os.unidade?.nome ?? null,
    titulo: a.titulo, tipo: a.tipoOs?.nome ?? null, colaboradores: quemConta(a).flatMap((id) => nomes.get(id) ?? []), situacao,
    quando: quando?.toISOString() ?? null, semHora: !concluida && a.semHorario && quando === a.dataAgendada,
    horas: concluida && a.iniciadaEm && a.concluidaEm ? tempoDeExecucaoMs(a.iniciadaEm, a.concluidaEm, a.pausas) / 3_600_000 : null,
  };
}

const ORDEM_CONCLUIDAS = [{ concluidaEm: { sort: "desc", nulls: "last" } }, { id: "asc" }] satisfies Prisma.AtividadeOsOrderByWithRelationInput[];
const ORDEM_DEMAIS = [{ dataAgendada: { sort: "desc", nulls: "last" } }, { id: "asc" }] satisfies Prisma.AtividadeOsOrderByWithRelationInput[];

/**
 * A lista de um número. `porPagina` null = inteira (o Exportar). A lista de um colaborador sai da mesma leitura da
 * tabela dele (quem estava e as horas de cada um): a soma das linhas é o número da tabela.
 */
export async function listaDoNumero(ctx: ContextoRelatorio, r: RecorteLista, pag: { pagina: number; porPagina: number } | null): Promise<ListaDoNumero> {
  const cortar = <T,>(todas: T[]) => {
    if (!pag) return { pagina: 1, total: todas.length, linhas: todas };
    const pagina = paginaValida(pag.pagina, pag.porPagina, todas.length);
    const { skip, take } = janela(pagina, pag.porPagina);
    return { pagina, total: todas.length, linhas: todas.slice(skip, skip + take) };
  };

  if (r.lista === "avaliacoes") {
    const faixa: Faixa = r.em ? faixaCortada(r.em, null) : null;
    const todas = (await avaliadasDaTela(ctx)).filter((a) =>
      (r.nota === null || a.avaliacao === r.nota)
      && (!r.colab || a.executores.some((e) => e.id === r.colab))
      && (!faixa || (!!a.confirmadoEm && a.confirmadoEm >= faixa.gte! && a.confirmadoEm < faixa.lt!))).sort(maisNova);
    const { linhas, ...resto } = cortar(todas);
    return { tipo: "avaliacoes", ...resto, linhas: await detalharAvaliacoes(ctx.empresaId, linhas), media: media(todas.map((a) => a.avaliacao)) };
  }

  if (r.lista === "formularios" || r.lista === "pontuados") {
    const { todas, detalhar, ...resumo } = await listaDeFormularios(ctx, r);
    const { linhas, ...resto } = cortar(todas);
    return { tipo: "formularios", ...resto, ...resumo, linhas: await detalhar(linhas) };
  }

  if (r.lista === "os-atendidas") {
    // As mesmas atividades concluídas da linha do colaborador; uma OS por linha, da conclusão mais nova para a mais antiga
    const lidas = await prisma.atividadeOs.groupBy({
      by: ["ordemServicoId"], where: whereAtividadesRelatorio(ctx, { ...r, lista: "concluidas" }), _max: { concluidaEm: true },
    });
    const ids = lidas.map((x) => ({ id: x.ordemServicoId, em: x._max.concluidaEm })).sort((a, b) => (b.em?.getTime() ?? 0) - (a.em?.getTime() ?? 0) || a.id.localeCompare(b.id));
    const { linhas, ...resto } = cortar(ids);
    return { tipo: "ordens", ...resto, linhas: await detalharOrdens(ctx.empresaId, linhas) };
  }

  if (ehListaOs(r.lista)) {
    const { ids, detalhar } = await listaDeOrdens(ctx, r);
    const { linhas, ...resto } = cortar(ids);
    return { tipo: "ordens", ...resto, linhas: await detalhar(linhas) };
  }

  if (ehListaOrcamento(r.lista)) {
    const { todos, valores, detalhar } = await listaDeOrcamentos(ctx, r);
    const { linhas, ...resto } = cortar(todos);
    return { tipo: "orcamentos", ...resto, valores, linhas: await detalhar(linhas) };
  }

  if (r.lista === "prazos") {
    const { todas, ...resto } = await listaDePrazos(ctx, r);
    return { tipo: "prazos", ...cortar(todas), ...resto };
  }

  if (r.lista === "vei-usos") {
    const { todos, horas, km, detalhar } = await listaDeUsos(ctx, r);
    const { linhas, ...resto } = cortar(todos);
    return { tipo: "usos", ...resto, horas, ...(km !== undefined && { km }), linhas: await detalhar(linhas) };
  }
  if (r.lista === "vei-custos") {
    const { todos, valor } = await listaDeCustos(ctx, r);
    return { tipo: "custos", ...cortar(todos), valor };
  }
  if (ehListaVeiculo(r.lista)) return { tipo: "veiculos", ...cortar(await listaDeVeiculos(ctx, r)) };

  if (ehListaDespesa(r.lista)) {
    const { todas, valor, detalhar } = await listaDeDespesas(ctx, r);
    const { linhas, ...resto } = cortar(todas);
    return { tipo: "despesas", ...resto, valor, linhas: await detalhar(linhas) };
  }

  if (r.lista === "pmoc") {
    const { todas, detalhar } = await listaDoPmoc(ctx, r);
    const { linhas, ...resto } = cortar(todas);
    return { tipo: "pmoc", ...resto, linhas: await detalhar(linhas) };
  }

  if (r.lista === "retornos" || r.lista === "garantias") {
    const { todos, detalhar } = await listaDeRetornos(ctx, r);
    const { linhas, ...resto } = cortar(todos);
    return { tipo: r.lista, ...resto, linhas: await detalhar(linhas) };
  }

  const select = selectLinha(ctx.agora);
  if (r.lista === "concluidas" && r.colab) {
    const colab = r.colab;
    const { atividades, horas } = await concluidasComHoras(ctx, colab);
    const dele = atividades.filter((a) => quemConta(a).includes(colab))
      .sort((a, b) => (b.concluidaEm?.getTime() ?? 0) - (a.concluidaEm?.getTime() ?? 0) || a.id.localeCompare(b.id));
    const { linhas, ...resto } = cortar(dele);
    const lidas = new Map<string, AtividadeLida>();
    for (let i = 0; i < linhas.length; i += 5000) {
      for (const a of await prisma.atividadeOs.findMany({ where: { empresaId: ctx.empresaId, id: { in: linhas.slice(i, i + 5000).map((x) => x.id) } }, select })) lidas.set(a.id, a);
    }
    const horasDe = (id: string) => horas.get(`${id}|${colab}`) ?? 0;
    return {
      tipo: "atividades", ...resto, horas: dele.reduce((s, a) => s + horasDe(a.id), 0),
      linhas: linhas.flatMap((x) => { const a = lidas.get(x.id); return a ? [{ ...linhaDaLista(a, ctx.agora), horas: horasDe(x.id) }] : []; }),
    };
  }

  const where = whereAtividadesRelatorio(ctx, r);
  const orderBy = r.lista === "concluidas" ? ORDEM_CONCLUIDAS : ORDEM_DEMAIS;
  const buscar = (j: { skip: number; take: number }) => prisma.atividadeOs.findMany({ where, orderBy, select, ...j });
  if (!pag) {
    const todas = await lerListaInteira(buscar);
    return { tipo: "atividades", pagina: 1, total: todas.length, horas: null, linhas: todas.map((a) => linhaDaLista(a, ctx.agora)) };
  }
  const total = await prisma.atividadeOs.count({ where });
  const pagina = paginaValida(pag.pagina, pag.porPagina, total);
  return { tipo: "atividades", pagina, total, horas: null, linhas: (await buscar(janela(pagina, pag.porPagina))).map((a) => linhaDaLista(a, ctx.agora)) };
}
