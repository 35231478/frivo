/**
 * Frivo IA: a VISITA POR FAZER de que a pessoa fala, achada pelo número da OS ou pelo cliente, com o dia, a hora, o
 * serviço e quem iria, se ditos. Duas que servem viram pergunta; o que foi dito e não confere vira aviso ou pergunta,
 * nunca escolha. Só leitura, no escopo de quem pergunta.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { escopoOs, lista, t, type ContextoIA } from "@/lib/ia/base";
import { citados, type Pendencia } from "@/lib/ia/achar-conta-server";
import { acharOs, escolherVisita, executores, nomesDe, numeroDito, quandoVisita, semOs, type OsAchada, type VisitaAchada } from "@/lib/ia/achar-visita-server";
import { comAbreviacao } from "@/lib/ia/abrir-os-server";
import { acharCliente, instanteDe } from "@/lib/ia/ferramentas-acoes";
import { nomeExibido } from "@/lib/clientes/nome-exibido";
import { chaveDiaBR, diaCivilDeChave, horaBR, inicioDiaBR } from "@/lib/fuso";

/** O que a pessoa disse para apontar a visita, com as palavras dela */
export interface VisitaDita { os?: string; cliente?: string; servico?: string; visita?: string; visitaHora?: string; sai?: string }
type Achada = { os: OsAchada; visita: VisitaAchada; avisos: string[] };
const MAX_OPCOES = 5;

const PESSOA = { select: { id: true, nome: true } } as const;
const SELECT_VISITA = {
  id: true, titulo: true, dataAgendada: true, semHorario: true, tipoOs: { select: { nome: true } }, tecnico: PESSOA, tecnicosEquipe: { select: { tecnico: PESSOA } },
  equipe: PESSOA, equipes: { select: { equipe: PESSOA } },
  ordemServico: { select: { id: true, numero: true, descricao: true, cliente: { select: { nome: true, nomeFantasia: true } } } },
} satisfies Prisma.AtividadeOsSelect;
type Marcada = Prisma.AtividadeOsGetPayload<{ select: typeof SELECT_VISITA }>;

const gente = (v: Marcada) => [...new Set([v.tecnico?.nome, ...v.tecnicosEquipe.map((x) => x.tecnico.nome)].filter((x): x is string => !!x))];
const equipesDe = (v: Marcada) => [v.equipe?.nome, ...v.equipes.map((x) => x.equipe.nome)].filter((x): x is string => !!x);
const ddmm = (chave: string) => chave.split("-").slice(1).reverse().join("/");

function perguntarQual(visitas: Marcada[], comCliente: boolean): Pendencia {
  const rotulo = (v: Marcada) => [v.ordemServico.numero, comCliente && nomeExibido(v.ordemServico.cliente), t(v.titulo, 50), quandoVisita(v), gente(v)[0] ?? "sem técnico"].filter(Boolean).join(", ");
  return {
    escolher: "visita", opcoes: visitas.slice(0, MAX_OPCOES).map(rotulo),
    listas: [lista("Visitas por fazer", "/atividades", visitas.length, visitas.map((v) => ({
      rotulo: `${v.ordemServico.numero} · ${quandoVisita(v)}`, detalhe: `${nomeExibido(v.ordemServico.cliente)} · ${t(v.titulo, 60)} · ${gente(v).join(", ") || "sem técnico"}`, href: `/ordens/${v.ordemServico.id}`,
    })), 10, undefined, ["visita", "visitas"])],
  };
}

/** Sem o número da OS: as visitas por fazer do cliente ou do dia, estreitadas pelo que a pessoa disse */
async function acharPeloCliente(i: VisitaDita, ctx: ContextoIA): Promise<{ marcada: Marcada; avisos: string[] } | Pendencia> {
  if (!i.cliente && !i.visita) return { faltando: i.sai ? "o cliente ou o dia da visita" : "o cliente ou o número da OS" };
  let clienteId: string | undefined, nome = "";
  if (i.cliente) {
    const c = await comAbreviacao(i.cliente, (dito) => acharCliente(dito, ctx));
    if (!("cliente" in c) || !c.cliente) return c as Pendencia;
    if (c.cliente.falta) return { erro: `${c.cliente.rotulo} não é cliente no cadastro.` };
    clienteId = c.cliente.id;
    nome = nomeExibido(c.cliente);
  }
  const doDia = (chave: string) => { const d = diaCivilDeChave(chave)!, inicio = inicioDiaBR(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); return { gte: inicio, lt: new Date(inicio.getTime() + 86_400_000) }; };
  if (i.visita && !instanteDe(i.visita, "12:00")) return { erro: "Data inválida." };
  // Sem corte na leitura: a segunda visita parecida fora da lista faria o cartão escolher no lugar da pessoa
  const todas = await prisma.atividadeOs.findMany({
    where: {
      empresaId: ctx.empresaId, status: "AGENDADA", ...(!clienteId && { dataAgendada: doDia(i.visita!) }),
      ordemServico: { empresaId: ctx.empresaId, status: { notIn: ["CONCLUIDA", "CANCELADA"] }, ...(clienteId && { clienteId }), AND: [escopoOs(ctx)] },
    },
    orderBy: [{ dataAgendada: "asc" }, { criadoEm: "asc" }], select: SELECT_VISITA,
  });
  if (!todas.length) {
    const andando = clienteId && await prisma.atividadeOs.findFirst({ where: { empresaId: ctx.empresaId, status: "EM_ANDAMENTO", ordemServico: { clienteId, AND: [escopoOs(ctx)] } }, select: { ordemServico: { select: { numero: true } } } });
    if (andando) return { erro: `A visita da ${andando.ordemServico.numero} já começou. A mudança é pela tela da OS.` };
    return { erro: clienteId ? `${nome} não tem visita por fazer.` : `Nenhuma visita por fazer em ${ddmm(i.visita!)}.` };
  }
  const porFazer = (l: Marcada[]) => `Visitas por fazer: ${l.slice(0, 4).map((v) => `${v.ordemServico.numero}, ${quandoVisita(v)}`).join("; ")}.`;
  let achadas = todas;
  const avisos: string[] = [];
  if (i.visita && clienteId) {
    achadas = achadas.filter((v) => v.dataAgendada && chaveDiaBR(v.dataAgendada) === i.visita);
    if (!achadas.length) return { erro: `${nome} não tem visita em ${ddmm(i.visita)}. ${porFazer(todas)}` };
  }
  if (i.sai) {
    const nomes = achadas.flatMap((v) => [...gente(v), ...equipesDe(v)].map((n) => ({ v, n })));
    const ditas = new Set(citados(i.sai, nomes, (x) => [x.n]).map((x) => x.v));
    if (!ditas.size) return { erro: `Nenhuma dessas visitas é de "${t(i.sai, 60)}". ${achadas.slice(0, 4).map((v) => `${v.ordemServico.numero}, ${quandoVisita(v)}: ${gente(v).join(", ") || "sem técnico"}`).join("; ")}.` };
    achadas = achadas.filter((v) => ditas.has(v));
  }
  if (i.visitaHora) {
    const naHora = achadas.filter((v) => v.dataAgendada && !v.semHorario && horaBR(v.dataAgendada) === i.visitaHora);
    if (!naHora.length) return { erro: `Nenhuma dessas visitas está às ${i.visitaHora}. ${porFazer(achadas)}` };
    achadas = naHora;
  }
  if (i.servico) {
    const ditas = citados(i.servico, achadas, (v) => [v.titulo, v.tipoOs?.nome ?? "", v.ordemServico.descricao ?? ""].filter(Boolean));
    if (ditas.length) achadas = ditas;
    else if (achadas.length === 1) avisos.push(`O serviço dito não confere com a visita: ${t(achadas[0].titulo, 60)}.`);
  }
  if (achadas.length > 1) return perguntarQual(achadas, !clienteId);
  return { marcada: achadas[0], avisos };
}

/** A visita por fazer de que a pessoa fala, ou o que falta para saber qual é */
export async function acharVisitaDita(i: VisitaDita, ctx: ContextoIA): Promise<Achada | { semVisita: OsAchada } | Pendencia> {
  if (!i.os) {
    const m = await acharPeloCliente(i, ctx);
    if (!("marcada" in m)) return m;
    const os = await acharOs(m.marcada.ordemServico.numero, ctx), visita = os?.atividades.find((a) => a.id === m.marcada.id);
    return os && visita ? { os, visita, avisos: m.avisos } : semOs(m.marcada.ordemServico.numero);
  }
  const os = await acharOs(numeroDito(i.os), ctx);
  if (!os) return semOs(i.os);
  // O número de uma OS com o nome de outro cliente: um dos dois está errado, e quem sabe é a pessoa
  if (i.cliente && !citados(i.cliente, [os.cliente], (c) => [c.nome, nomeExibido(c)]).length) return { erro: `A ${os.numero} é de ${nomeExibido(os.cliente)}, e não de "${t(i.cliente, 60)}".` };
  if (os.status === "CANCELADA") return { erro: `A ${os.numero} está cancelada.` };
  if (os.status === "CONCLUIDA") return { erro: `A ${os.numero} está concluída. Reabra pela tela da OS para alterar a visita.` };
  if (!os.atividades.some((a) => a.status === "AGENDADA")) return { semVisita: os };
  const v = escolherVisita(os, { dia: i.visita, hora: i.visitaHora, tecnico: i.sai });
  if (!("visita" in v)) return v;
  if (i.sai && !citados(i.sai, [v.visita], (x) => [...executores(x).map((p) => p.nome), ...equipesDaVisita(x).map((e) => e.nome)]).length) {
    return { erro: `A visita da ${os.numero} não é de "${t(i.sai, 60)}". Quem vai: ${nomesDe(executores(v.visita))}.` };
  }
  return { os, visita: v.visita, avisos: [] };
}

/** As equipes da visita, sem repetir */
export const equipesDaVisita = (v: VisitaAchada) => [v.equipe, ...v.equipes.map((x) => x.equipe)].filter((x, n, l): x is { id: string; nome: string } => !!x && l.findIndex((y) => y?.id === x.id) === n);
