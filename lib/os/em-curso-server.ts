/**
 * A VISITA EM CURSO DE OUTRO DIA — a regra única do Meu dia, do Painel, da Linha do tempo, do Mapa e da Agenda.
 *
 * O dia de uma visita é o AGENDADO. Quem chegou às 23:58 e abre o app às 00:02 continua no mesmo atendimento: a visita
 * segue no dia de hoje até concluir ou pausar. Está em curso:
 *   • a atividade EM ANDAMENTO, sem término informado (o que já foi feito) nem pausa aberta (a pausada fica no app, para retomar, e não ocupa o dia do escritório);
 *   • a AGENDADA com o "Cheguei" registrado e ainda sem início, se a chegada é do dia agendado ou depois dele. Reagendada
 *     depois da chegada, ou encerrada como "não concluída" (fica sem data), a chegada antiga não vale mais.
 * Só o dia de HOJE recebe a visita de outro dia; no dia dela, ela continua como sempre.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, inicioHojeBR } from "@/lib/fuso";
import { chegadaVale } from "@/lib/tecnico/aviso-cliente";

/**
 * 23/12: quando a última visita de cada atividade foi encerrada sem concluir. O "Cheguei" e o "a caminho" até essa hora
 * são daquela visita: o retorno, mesmo no mesmo dia e com outro técnico, começa do zero.
 */
export async function fimDaVisitaNaoConcluida(atividadeIds: string[]): Promise<Map<string, Date>> {
  if (!atividadeIds.length) return new Map();
  const pausas = await prisma.atividadePausa.findMany({
    where: { atividadeId: { in: atividadeIds }, naoConcluida: true, fim: { not: null } }, orderBy: { fim: "asc" }, select: { atividadeId: true, fim: true },
  });
  return new Map(pausas.map((p) => [p.atividadeId, p.fim!]));
}

/** A chegada ainda aberta (sem início) de visitas agendadas para antes de hoje: id → o toque */
export async function chegadasAbertas(onde: Prisma.AtividadeOsWhereInput, agora: Date = new Date()): Promise<Map<string, { em: Date; status: string }>> {
  const linhas = await prisma.atividadeOs.findMany({
    where: { AND: [onde, { status: "AGENDADA", dataAgendada: { lt: inicioHojeBR(agora) }, avisosCliente: { some: { evento: "CHEGOU" } } }] },
    select: {
      id: true, dataAgendada: true,
      avisosCliente: { where: { evento: "CHEGOU" }, orderBy: { registradoEm: "desc" }, take: 1, select: { registradoEm: true, avisoStatus: true } },
    },
  });
  const encerradas = await fimDaVisitaNaoConcluida(linhas.map((a) => a.id));
  return new Map(linhas.flatMap((a) => {
    const c = a.avisosCliente[0], fim = encerradas.get(a.id);
    return c && !(fim && c.registradoEm <= fim) && chegadaVale(c.registradoEm, chaveDiaBR(a.dataAgendada!), agora) ? [[a.id, { em: c.registradoEm, status: c.avisoStatus }] as const] : [];
  }));
}

/** As visitas em curso que não são do dia de hoje (agendadas para outro dia, ou sem data), para as telas do escritório */
export async function idsEmCursoDeOutroDia(empresaId: string, agora: Date = new Date()): Promise<string[]> {
  const base: Prisma.AtividadeOsWhereInput = { empresaId, ordemServico: { status: { not: "CANCELADA" } } };
  const [andamento, chegadas] = await Promise.all([
    prisma.atividadeOs.findMany({
      where: {
        ...base, status: "EM_ANDAMENTO", concluidaEm: null, pausas: { none: { fim: null } },
        OR: [{ dataAgendada: null }, { dataAgendada: { lt: inicioHojeBR(agora) } }, { dataAgendada: { gte: inicioHojeBR(agora, 1) } }],
      },
      select: { id: true },
    }),
    chegadasAbertas(base, agora),
  ]);
  return [...andamento.map((a) => a.id), ...chegadas.keys()];
}

/** O dia de hoje das telas do escritório: o agendado para hoje e o que segue em curso de outro dia */
export async function ondeDiaDeHoje(empresaId: string, agora: Date = new Date()): Promise<Prisma.AtividadeOsWhereInput> {
  const deHoje = { dataAgendada: { gte: inicioHojeBR(agora), lt: inicioHojeBR(agora, 1) } };
  const ids = await idsEmCursoDeOutroDia(empresaId, agora);
  return ids.length ? { OR: [deHoje, { id: { in: ids } }] } : deHoje;
}

/** "31/12": o dia em que a visita ficou (o do início; sem ele, o da chegada ou o agendado) */
export const desdeQuandoEmCurso = (a: { iniciadaEm?: Date | null; dataAgendada: Date | null }, chegou?: Date | null): string | null => {
  const quando = a.iniciadaEm ?? chegou ?? a.dataAgendada;
  return quando ? chaveDiaBR(quando).split("-").reverse().slice(0, 2).join("/") : null;
};
