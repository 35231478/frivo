/**
 * O escritório CANCELOU ou EXCLUIU a visita (a OS continua), ou ela VOLTOU depois de cancelada: o colaborador recebe na
 * hora. O cancelamento da OS inteira e a troca de técnico têm o aviso deles (eventos › notificarOsCancelada e saida-visita).
 *  - a visita excluída some do banco: quem chama lê o retrato ANTES (retratoDasVisitas) e o envio confere depois se ela
 *    saiu mesmo (transação desfeita não avisa);
 *  - várias visitas da mesma ação viram um aviso só por colaborador; visita encerrada ou de dia passado não avisa.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, chaveDiaCivil, ehDiaCivil } from "@/lib/fuso";
import { enviarPush, usuariosDosTecnicos } from "@/lib/push/servidor";
import { clienteNoAviso, quandoBR, urlAppAtividade, urlOs, type MensagemPush, type QuemRecebe } from "@/lib/push/tipos";
import { msgSaiuDaVisita, validadeDoAviso, type VisitaQueSaiu } from "@/lib/push/saida-visita";

export interface RetratoDaVisita extends VisitaQueSaiu { id: string; osId: string; status: string; tecnicoIds: string[] }

type Db = Pick<Prisma.TransactionClient, "atividadeOs">;

export async function retratoDasVisitas(db: Db, empresaId: string, where: Prisma.AtividadeOsWhereInput): Promise<RetratoDaVisita[]> {
  const lidas = await db.atividadeOs.findMany({
    where: { AND: [where, { empresaId }] }, orderBy: [{ dataAgendada: "asc" }, { id: "asc" }],
    select: {
      id: true, status: true, tecnicoId: true, dataAgendada: true, semHorario: true, tecnicosEquipe: { select: { tecnicoId: true } },
      ordemServico: { select: { id: true, numero: true, cliente: { select: { nome: true, nomeFantasia: true } } } },
    },
  });
  return lidas.map((a) => ({
    id: a.id, osId: a.ordemServico.id, status: a.status, osNumero: a.ordemServico.numero,
    cliente: a.ordemServico.cliente?.nomeFantasia || a.ordemServico.cliente?.nome || null,
    quando: a.dataAgendada, semHorario: a.semHorario || (!!a.dataAgendada && ehDiaCivil(a.dataAgendada)),
    tecnicoIds: [...new Set([a.tecnicoId, ...a.tecnicosEquipe.map((t) => t.tecnicoId)].filter((t): t is string => !!t))],
  }));
}

const aindaVem = (v: RetratoDaVisita, agora: Date) => !v.quando || chaveDiaCivil(v.quando) >= chaveDiaBR(agora);

/** Sem o cliente, para quem não vê os dados dele no app */
const paraEsta = <V extends { cliente: string | null }>(q: QuemRecebe, visitas: V[]): V[] => visitas.map((v) => ({ ...v, cliente: clienteNoAviso(q, v.cliente) }));

/** As visitas de cada colaborador (uma pessoa, um aviso) */
export function porTecnico(visitas: RetratoDaVisita[]): Map<string, RetratoDaVisita[]> {
  const m = new Map<string, RetratoDaVisita[]>();
  for (const v of visitas) for (const t of v.tecnicoIds) m.set(t, [...(m.get(t) ?? []), v]);
  return m;
}

export async function notificarVisitaCancelada(empresaId: string, antes: RetratoDaVisita[], agora = new Date()) {
  const abertas = antes.filter((v) => v.status !== "CONCLUIDA" && v.status !== "CANCELADA" && aindaVem(v, agora));
  if (!abertas.length) return;
  // Só o que saiu mesmo: a que continua de pé (gravação desfeita) não avisa
  const dePe = new Set((await prisma.atividadeOs.findMany({ where: { id: { in: abertas.map((v) => v.id) }, empresaId, status: { not: "CANCELADA" } }, select: { id: true } })).map((a) => a.id));
  for (const [tecnicoId, visitas] of porTecnico(abertas.filter((v) => !dePe.has(v.id)))) {
    const msg = (q: QuemRecebe): MensagemPush => ({ ...msgSaiuDaVisita(paraEsta(q, visitas), false, agora, visitas[0].id), validadeSegundos: validadeDoAviso(visitas, agora) });
    await enviarPush({
      empresaId, tipo: "OS_CANCELADA", alcance: "pessoal", usuarios: await usuariosDosTecnicos(empresaId, [tecnicoId]),
      chave: `visita-cancelada:${tecnicoId}:${visitas[0].id}:${agora.getTime()}`,
      mensagem: (q) => (q.restrito ? msg(q) : { ...msg(q), url: urlOs(visitas[0].osId) }),
    });
  }
}

/** O texto de quem foi avisado de que não precisava ir e agora precisa (puro) */
export function msgVisitaVoltou(visitas: Pick<RetratoDaVisita, "id" | "osNumero" | "cliente" | "quando" | "semHorario">[]): MensagemPush {
  const v = visitas[0], comum = { url: urlAppAtividade(v.id), tag: `atividade-${v.id}`, acao: "Ver" };
  if (visitas.length === 1) return {
    ...comum, titulo: `Visita de volta na agenda: ${v.osNumero}`,
    corpo: [v.cliente, v.quando ? quandoBR(v.quando, !v.semHorario) : "Sem data marcada"].filter(Boolean).join(" · "),
  };
  return { ...comum, url: "/tecnico?ver=agenda", titulo: `${visitas.length} visitas de volta na agenda`, corpo: [...new Set(visitas.map((x) => x.osNumero))].slice(0, 3).join(", ") };
}

/** A OS ou a visita cancelada foi reaberta: relê e avisa quem está nela agora */
export async function notificarVisitaVoltou(empresaId: string, alvo: { osId: string } | { atividadeId: string }, agora = new Date()) {
  const lidas = await retratoDasVisitas(prisma, empresaId, {
    ...("osId" in alvo ? { ordemServicoId: alvo.osId } : { id: alvo.atividadeId }),
    status: { in: ["AGENDADA", "EM_ANDAMENTO"] }, ordemServico: { status: { notIn: ["CANCELADA", "CONCLUIDA"] } },
  });
  for (const [tecnicoId, visitas] of porTecnico(lidas.filter((v) => aindaVem(v, agora)))) {
    const msg = (q: QuemRecebe) => msgVisitaVoltou(paraEsta(q, visitas));
    await enviarPush({
      empresaId, tipo: "OS_NOVA", alcance: "pessoal", usuarios: await usuariosDosTecnicos(empresaId, [tecnicoId]),
      chave: `visita-voltou:${tecnicoId}:${visitas[0].id}:${agora.getTime()}`,
      mensagem: (q) => (q.restrito ? msg(q) : { ...msg(q), url: urlOs(visitas[0].osId) }),
    });
  }
}
