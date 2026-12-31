/**
 * A AGENDA DO PORTAL: as visitas marcadas (próximas e a reagendar). O dia é o da agenda da OS (`visitaParaOCliente`), o
 * mesmo do Início, dos Chamados e do detalhe: a visita marcada ou remarcada dentro da OS, sem mudar a previsão, também entra.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { filtrosDaAgenda } from "@/lib/portal/agenda-filtros";
import { inicioHojeBR } from "@/lib/fuso";
import { visitaParaOCliente, type AtividadeAgendada, type VisitaDoCliente } from "@/lib/portal/inicio";

/** As situações em que ainda pode haver visita por vir */
const A_VIR = ["AGENDADA", "AGUARDANDO_ATENDIMENTO"] as const;
/** Em serviço, mas com outra visita marcada (o retorno com a peça): entra pela atividade que não começou */
const COM_RETORNO = [...A_VIR, "EM_ANDAMENTO", "PAUSADA", "AGUARDANDO_PECA"] as const;

/** O que a visita precisa ler de cada atividade */
export const SELECT_ATIVIDADE_DA_VISITA = { status: true, dataAgendada: true, semHorario: true, iniciadaEm: true } satisfies Prisma.AtividadeOsSelect;

/**
 * Os ids das OS com visita por vir ou que ficou para trás, até `limite` de cada: pela previsão da OS e pela data das
 * atividades que não começaram. `doCliente` traz a empresa, o cliente e o escopo da pessoa (os locais dela).
 */
export async function osComVisita(doCliente: Prisma.OrdemServicoWhereInput & { empresaId: string; clienteId: string }, limite: number, agora: Date = new Date()): Promise<string[]> {
  const f = filtrosDaAgenda(agora);
  const pelaOs = (quando: Prisma.OrdemServicoWhereInput) => prisma.ordemServico.findMany({
    where: { ...doCliente, empresaId: doCliente.empresaId, status: { in: [...A_VIR] }, AND: [quando] }, select: { id: true }, orderBy: { previsaoConclusao: "asc" }, take: limite,
  }).then((l) => l.map((o) => o.id));
  const pelaAtividade = (dataAgendada: Prisma.DateTimeNullableFilter) => prisma.atividadeOs.findMany({
    where: { empresaId: doCliente.empresaId, status: { notIn: ["CANCELADA", "CONCLUIDA"] }, iniciadaEm: null, dataAgendada, ordemServico: { ...doCliente, status: { in: [...COM_RETORNO] } } },
    // Uma OS com várias atividades conta uma vez no limite
    distinct: ["ordemServicoId"], select: { ordemServicoId: true }, orderBy: { dataAgendada: "asc" }, take: limite,
  }).then((l) => l.map((a) => a.ordemServicoId));
  const hoje = inicioHojeBR(agora);
  const listas = await Promise.all([pelaOs(f.proximas), pelaOs(f.atrasadas), pelaAtividade({ gte: hoje }), pelaAtividade({ lt: hoje })]);
  return [...new Set(listas.flat())];
}

/** Separa as próximas das que ficaram para trás, na ordem do dia e da hora */
export function separarVisitas<T extends { status: string; previsaoConclusao: Date | null; atividades: readonly (AtividadeAgendada & { status?: string })[] }>(
  oss: readonly T[], agora: Date = new Date(),
): { proximas: { os: T; visita: VisitaDoCliente<T["atividades"][number]> }[]; atrasadas: { os: T; visita: VisitaDoCliente<T["atividades"][number]> }[] } {
  const quando = (v: { dia: string | null; hora: string | null }) => `${v.dia} ${v.hora ?? "99:99"}`;
  const todas = oss.map((os) => ({ os, visita: visitaParaOCliente(os.atividades, os.previsaoConclusao, agora) })).filter((x) => x.visita.dia)
    .sort((a, b) => quando(a.visita).localeCompare(quando(b.visita)));
  return {
    proximas: todas.filter((x) => !x.visita.passou),
    // Em serviço não é "a reagendar": o técnico já esteve no local
    atrasadas: todas.filter((x) => x.visita.passou && (A_VIR as readonly string[]).includes(x.os.status)),
  };
}
