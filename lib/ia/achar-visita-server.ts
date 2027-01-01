/**
 * Frivo IA, tarefas pelo chat (grupo 2): achar a OS e a VISITA de que a pessoa fala ("a visita da OS-105", "a do
 * Rafael", "a de quinta"). Sempre na empresa da sessão e no escopo "Ver só os próprios" de OS. Com mais de uma visita
 * por fazer, nunca escolhe: devolve as opções com o dia, a hora e quem executa.
 */
import { prisma } from "@/lib/prisma";
import { comEscopo } from "@/lib/escopo/proprios";
import { chaveDiaBR, horaBR } from "@/lib/fuso";
import { citados, type Pendencia } from "@/lib/ia/achar-conta-server";
import { escopoOs, filtroNumero, lista, nomeCli, t, type ContextoIA, type ListaIA } from "@/lib/ia/base";
import { LABELS_STATUS_OS } from "@/lib/utils";

const PESSOA = { select: { id: true, nome: true } } as const;

export async function acharOs(numero: string, ctx: ContextoIA) {
  return prisma.ordemServico.findFirst({
    where: comEscopo(filtroNumero(numero, ctx.empresaId), escopoOs(ctx)),
    orderBy: { criadoEm: "desc" },
    select: {
      id: true, numero: true, status: true, statusManual: true, descricao: true, prioridade: true, prazoExecucao: true, previsaoConclusao: true, contratoId: true,
      cliente: { select: { nome: true, nomeFantasia: true } },
      medicaoItens: { select: { medicao: { select: { status: true } } } },
      atividades: {
        orderBy: [{ dataAgendada: "asc" }, { criadoEm: "asc" }],
        select: {
          id: true, titulo: true, status: true, dataAgendada: true, semHorario: true, tipoOsId: true, equipeId: true,
          tipoOs: { select: { nome: true } }, tecnico: PESSOA, tecnicosEquipe: { select: { tecnico: PESSOA }, orderBy: { criadoEm: "asc" } },
          equipes: { select: { equipe: { select: { id: true, nome: true } } }, orderBy: { criadoEm: "asc" } }, equipe: { select: { id: true, nome: true } },
          veiculo: { select: { placa: true } },
        },
      },
    },
  });
}
export type OsAchada = NonNullable<Awaited<ReturnType<typeof acharOs>>>;
export type VisitaAchada = OsAchada["atividades"][number];

/** "os205", "OS nº 205" → "205", que a busca acha nos dois formatos de número */
export const numeroDito = (s: string) => /^o\.?\s?s\.?\s*(?:n(?:[º°o.]|[uú]mero)?\s*)?(\d{1,9})$/i.exec(s.trim())?.[1] ?? s;
export const semOs = (numero: string) => ({ erro: `OS ${t(numero, 30)} não encontrada.` });

/** "17/12 às 14:00" (ou "17/12, sem horário"; "sem data") */
export function quandoVisita(v: Pick<VisitaAchada, "dataAgendada" | "semHorario">): string {
  if (!v.dataAgendada) return "sem data";
  const [, m, d] = chaveDiaBR(v.dataAgendada).split("-");
  return v.semHorario ? `${d}/${m}, sem horário` : `${d}/${m} às ${horaBR(v.dataAgendada)}`;
}

/** Quem executa a visita, o responsável primeiro, sem repetir */
export const executores = (v: VisitaAchada) =>
  [v.tecnico, ...v.tecnicosEquipe.map((x) => x.tecnico)].filter((x, i, l): x is { id: string; nome: string } => !!x && l.findIndex((y) => y?.id === x.id) === i);

export const nomesDe = (l: { nome: string }[]) => (l.length ? l.map((x) => x.nome).join(", ") : "sem técnico");

export const linhaDaOs = (os: OsAchada) => `OS: ${os.numero}, ${nomeCli(os.cliente)}`;
export const registroDaOs = (os: Pick<OsAchada, "id" | "numero">) => [{ rotulo: os.numero, href: `/ordens/${os.id}` }];

/** As visitas da OS como lista com link, para a pergunta "qual delas?" */
export const listaDaOs = (os: OsAchada, visitas: VisitaAchada[]): ListaIA =>
  lista(`Visitas da ${os.numero}`, `/ordens/${os.id}`, visitas.length, visitas.map((v) => ({
    rotulo: quandoVisita(v), detalhe: `${t(v.titulo, 60)} · ${nomesDe(executores(v))}`, href: `/ordens/${os.id}`,
  })), 10, undefined, ["visita", "visitas"]);

/** A visita por fazer: a única, ou a do dia, da hora ou do técnico que a pessoa disse */
export function escolherVisita(os: OsAchada, o: { dia?: string; hora?: string; tecnico?: string } = {}): { visita: VisitaAchada } | Pendencia {
  const porFazer = os.atividades.filter((a) => a.status === "AGENDADA");
  if (!porFazer.length) {
    const andando = os.atividades.some((a) => a.status === "EM_ANDAMENTO");
    return { erro: andando ? `A visita da ${os.numero} já começou. A mudança é pela tela da OS.` : `A ${os.numero} não tem visita por fazer.` };
  }
  let achadas = o.dia ? porFazer.filter((v) => v.dataAgendada && chaveDiaBR(v.dataAgendada) === o.dia) : porFazer;
  if (o.tecnico && achadas.length > 1) {
    const pessoas = achadas.flatMap((v) => executores(v).map((p) => ({ v, nome: p.nome })));
    const ditas = new Set(citados(o.tecnico, pessoas, (x) => [x.nome]).map((x) => x.v));
    if (ditas.size) achadas = achadas.filter((v) => ditas.has(v));
  }
  if (o.hora) achadas = achadas.filter((v) => v.dataAgendada && !v.semHorario && horaBR(v.dataAgendada) === o.hora);
  if (!achadas.length) return { erro: `A ${os.numero} não tem visita ${o.hora ? "nessa hora" : "nesse dia"}. Visitas por fazer: ${porFazer.slice(0, 4).map(quandoVisita).join("; ")}.` };
  if (achadas.length > 1) return { escolher: "visita", opcoes: achadas.slice(0, 5).map((v) => `${quandoVisita(v)}, ${nomesDe(executores(v))}`), listas: [listaDaOs(os, achadas)] };
  return { visita: achadas[0] };
}

export const rotuloStatusOs = (s: string) => LABELS_STATUS_OS[s] ?? s;
