import { prisma } from "@/lib/prisma";
import { pode, type Permissoes } from "@/lib/permissoes";
import { filtroOrdens } from "@/lib/escopo/proprios";
import { inicioHojeBR } from "@/lib/fuso";
import type { VisitaDoCliente } from "./visitas-cabecalho";

interface Quem { id: string; empresaId: string; permissoes?: Permissoes | null; role?: string | null }

/** As visitas em aberto do cliente que o cabeçalho usa. Exige ver as OS; "Ver só os próprios" vale aqui também. Só leitura. */
export async function visitasEmAberto(u: Quem, clienteId: string, agora = new Date()): Promise<VisitaDoCliente[]> {
  if (!pode(u.permissoes, "ordens", "visualizar", u.role ?? undefined)) return [];
  const da = { empresaId: u.empresaId, arquivadaEm: null, ordemServico: { empresaId: u.empresaId, clienteId, status: { notIn: ["CANCELADA", "CONCLUIDA"] as const }, ...filtroOrdens(u) } };
  const select = { status: true, dataAgendada: true, semHorario: true, tecnico: { select: { nome: true } }, ordemServico: { select: { id: true, numero: true } } } as const;
  const hoje = inicioHojeBR(agora);
  const [andamento, atrasada, proxima] = await Promise.all([
    prisma.atividadeOs.findFirst({ where: { ...da, status: "EM_ANDAMENTO", dataAgendada: { not: null } } as never, orderBy: { dataAgendada: "desc" }, select }),
    prisma.atividadeOs.findFirst({ where: { ...da, status: "AGENDADA", dataAgendada: { lt: hoje } } as never, orderBy: { dataAgendada: "desc" }, select }),
    prisma.atividadeOs.findFirst({ where: { ...da, status: "AGENDADA", dataAgendada: { gte: hoje } } as never, orderBy: { dataAgendada: "asc" }, select }),
  ]);
  return [atrasada, andamento, proxima].flatMap((a) => (a?.dataAgendada ? [{
    osId: a.ordemServico.id, numero: a.ordemServico.numero, status: a.status as VisitaDoCliente["status"], quando: a.dataAgendada.toISOString(), semHorario: a.semHorario, tecnico: a.tecnico?.nome ?? null,
  }] : []));
}
