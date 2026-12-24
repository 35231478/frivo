/**
 * RELATÓRIOS DO OPERACIONAL › ORDENS DE SERVIÇO: quantas foram abertas e concluídas, por tipo e por dia, e as listas.
 *
 * Nenhuma regra nova: a abertura é a do Cumprimento de prazos (a do chamado; sem chamado, a criação da OS); a atrasada é
 * a de lib/os/prazo-execucao (a mesma da lista de OS e do sino); o tipo é o da ficha da OS (./contexto › whereTipoDaOs).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { lerListaInteira } from "@/lib/exportacao/lista-inteira";
import { whereOsAtrasada } from "@/lib/os/prazo-execucao";
import { SEM_TIPO, VARIOS_TIPOS, type RecorteLista } from "./abas";
import { faixaCortada, type Faixa } from "./atividades";
import { faixaDoPeriodo, whereOs, whereOsDosColaboradores, whereTiposDaOs, type ContextoRelatorio } from "./contexto";
import { seriesDoPeriodo, type SerieGrafico } from "./grafico";
import { tiposPorNome } from "./tipos-mesmo-nome-server";

export interface PainelOrdens {
  abertas: number; concluidas: number;
  /** As de agora, de todo o período */
  atrasadas: number;
  /** As abertas no período, por tipo; id SEM_TIPO = sem tipo, VARIOS_TIPOS = atividades de tipos diferentes */
  porTipo: { id: string; nome: string; quantas: number }[];
  serieAbertas: SerieGrafico; serieConcluidas: SerieGrafico;
}

const abertaEm = (faixa: Faixa): Prisma.OrdemServicoWhereInput => (faixa ? { OR: [{ chamadoAbertoEm: faixa }, { chamadoAbertoEm: null, criadoEm: faixa }] } : {});

function whereOrdens(ctx: ContextoRelatorio, r: Pick<RecorteLista, "lista" | "em">): Prisma.OrdemServicoWhereInput {
  const faixa = faixaCortada(r.em, faixaDoPeriodo(ctx.filtros.periodo));
  return {
    AND: [
      whereOs(ctx), whereTiposDaOs(ctx.filtros.tipoOsIds), whereOsDosColaboradores(ctx.filtros.tecnicoIds),
      r.lista === "os-atrasadas" ? whereOsAtrasada(ctx.agora)
        : r.lista === "os-concluidas" ? { status: "CONCLUIDA", ...(faixa && { dataConclusao: faixa }) } : abertaEm(faixa),
    ],
  };
}

export interface OsLida { id: string; em: Date | null; tipo: string }

/** As OS de uma lista, da mais nova para a mais antiga, com o tipo de cada uma */
async function lerOrdens(ctx: ContextoRelatorio, r: Pick<RecorteLista, "lista" | "em">): Promise<OsLida[]> {
  const [lidas, nomes] = await Promise.all([lerListaInteira((j) => prisma.ordemServico.findMany({
    where: whereOrdens(ctx, r), orderBy: { id: "asc" }, select: { id: true, chamadoAbertoEm: true, criadoEm: true, dataConclusao: true, tipoOsId: true }, ...j,
  }), 20_000), tiposPorNome(ctx.empresaId)]);
  // Só as sem tipo próprio olham as atividades
  const semTipo = lidas.filter((o) => !o.tipoOsId).map((o) => o.id);
  const tipos = new Map<string, Set<string>>();
  for (let i = 0; i < semTipo.length; i += 5000) {
    for (const g of await prisma.atividadeOs.groupBy({
      by: ["ordemServicoId", "tipoOsId"], where: { empresaId: ctx.empresaId, ordemServicoId: { in: semTipo.slice(i, i + 5000) }, status: { not: "CANCELADA" }, tipoOsId: { not: null } },
    })) { const s = tipos.get(g.ordemServicoId), t = nomes.chaveDe(g.tipoOsId!); if (s) s.add(t); else tipos.set(g.ordemServicoId, new Set([t])); }
  }
  const tipoDe = (id: string) => { const t = tipos.get(id); return !t ? SEM_TIPO : t.size > 1 ? VARIOS_TIPOS : [...t][0]; };
  return lidas.map((o) => ({ id: o.id, em: r.lista === "os-concluidas" ? o.dataConclusao : o.chamadoAbertoEm ?? o.criadoEm, tipo: o.tipoOsId ? nomes.chaveDe(o.tipoOsId) : tipoDe(o.id) }))
    .sort((a, b) => (b.em?.getTime() ?? 0) - (a.em?.getTime() ?? 0) || a.id.localeCompare(b.id));
}

export async function painelOrdens(ctx: ContextoRelatorio): Promise<PainelOrdens> {
  const [abertas, concluidas, atrasadas] = await Promise.all([
    lerOrdens(ctx, { lista: "os-abertas", em: null }),
    lerListaInteira((j) => prisma.ordemServico.findMany({ where: whereOrdens(ctx, { lista: "os-concluidas", em: null }), orderBy: { id: "asc" }, select: { dataConclusao: true }, ...j }), 20_000),
    prisma.ordemServico.count({ where: whereOrdens(ctx, { lista: "os-atrasadas", em: null }) }),
  ]);
  const porTipo = new Map<string, number>();
  for (const o of abertas) porTipo.set(o.tipo, (porTipo.get(o.tipo) ?? 0) + 1);
  const nomes = await tiposPorNome(ctx.empresaId);
  const nomeDe = (id: string) => (id === SEM_TIPO ? "Sem tipo" : id === VARIOS_TIPOS ? "Mais de um tipo" : nomes.nomeDe(id) ?? "Tipo excluído");
  const [serieAbertas, serieConcluidas] = seriesDoPeriodo(ctx.filtros.periodo.dias, [
    { dias: abertas.map((o) => chaveDiaBR(o.em!)), valorDe: (is) => is.length },
    { dias: concluidas.flatMap((o) => (o.dataConclusao ? [chaveDiaBR(o.dataConclusao)] : [])), valorDe: (is) => is.length },
  ]);
  return {
    abertas: abertas.length, concluidas: concluidas.length, atrasadas, serieAbertas, serieConcluidas,
    porTipo: [...porTipo].map(([id, quantas]) => ({ id, nome: nomeDe(id), quantas })).sort((a, b) => b.quantas - a.quantas || a.nome.localeCompare(b.nome, "pt-BR")),
  };
}

/* ───────── a lista ───────── */

export interface LinhaOsRelatorio {
  id: string; numero: string; cliente: string; local: string | null; tipo: string | null; colaboradores: string[]; status: string;
  abertura: string; conclusao: string | null;
}

export async function listaDeOrdens(ctx: ContextoRelatorio, r: RecorteLista): Promise<{ ids: OsLida[]; detalhar: (l: OsLida[]) => Promise<LinhaOsRelatorio[]> }> {
  const lidas = await lerOrdens(ctx, r);
  return { ids: r.tipo ? lidas.filter((o) => o.tipo === r.tipo) : lidas, detalhar: (l) => detalharOrdens(ctx.empresaId, l) };
}

export async function detalharOrdens(empresaId: string, ordens: Pick<OsLida, "id">[]): Promise<LinhaOsRelatorio[]> {
  const de = new Map<string, LinhaOsRelatorio>();
  for (let i = 0; i < ordens.length; i += 2000) {
    for (const o of await prisma.ordemServico.findMany({
      where: { empresaId, id: { in: ordens.slice(i, i + 2000).map((x) => x.id) } },
      select: {
        id: true, numero: true, chamadoNumero: true, status: true, chamadoAbertoEm: true, criadoEm: true, dataConclusao: true, tipoOs: { select: { nome: true } },
        cliente: { select: { nome: true, nomeFantasia: true } }, unidade: { select: { nome: true } },
        atividades: { where: { status: { not: "CANCELADA" } }, orderBy: { criadoEm: "asc" }, select: { tipoOs: { select: { nome: true } }, tecnico: { select: { nome: true } }, tecnicosEquipe: { select: { tecnico: { select: { nome: true } } }, orderBy: { criadoEm: "asc" } } } },
      },
    })) {
      de.set(o.id, {
        id: o.id, numero: o.chamadoNumero ?? o.numero, cliente: o.cliente.nomeFantasia || o.cliente.nome, local: o.unidade?.nome ?? null,
        tipo: o.tipoOs?.nome ?? ([...new Set(o.atividades.flatMap((a) => a.tipoOs?.nome ?? []))].join(", ") || null),
        colaboradores: [...new Set(o.atividades.flatMap((a) => [...(a.tecnico ? [a.tecnico.nome] : []), ...a.tecnicosEquipe.map((t) => t.tecnico.nome)]))],
        status: o.status, abertura: (o.chamadoAbertoEm ?? o.criadoEm).toISOString(), conclusao: o.status === "CONCLUIDA" ? o.dataConclusao?.toISOString() ?? null : null,
      });
    }
  }
  return ordens.flatMap((x) => de.get(x.id) ?? []);
}
