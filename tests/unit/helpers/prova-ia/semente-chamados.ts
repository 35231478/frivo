/**
 * As solicitações que os clientes abriram, por cima da empresa de semente-dia: seis pendentes, uma já aceita e uma de
 * outra empresa. Mais o terceiro técnico e a equipe. "Agora" é terça-feira, 15/12/2026, 10:00 em Brasília.
 */
import { hora } from "./semente";

export async function semearChamados(prisma: any) {
  const e1 = { empresaId: "e1" };
  await prisma.tecnico.create({ data: { id: "t-bruno", ...e1, nome: "Bruno Teixeira", cpf: "3", telefone: "3", email: "bruno@gelobom.exemplo" } });
  await prisma.equipe.create({ data: { id: "eq-alfa", ...e1, nome: "Equipe Alfa", liderId: "t-ana", membros: { connect: [{ id: "t-ana" }, { id: "t-bruno" }] } } });
  const chamado = (n: number, clienteId: string, descricao: string, aberto: string, extra: Record<string, unknown> = {}) => prisma.ordemServico.create({ data: {
    id: `os${n}`, ...e1, numero: `OS-${n}`, clienteId, unidadeId: `un-${clienteId}`, criadoPorId: "u-e1", descricao, origem: "PORTAL_CLIENTE", status: "AGUARDANDO_ATENDIMENTO",
    chamadoAbertoEm: hora(aberto), criadoEm: hora(aberto), ...extra,
  } });
  await prisma.tecnico.findMany({ where: e1, select: { id: true } }).then((l: { id: string }[]) => Promise.all(l.map((x) => prisma.tecnico.update({ where: { id: x.id }, data: { competencias: { connect: [{ id: "to-cor" }, { id: "to-pre" }] } } }))));
  await chamado(401, "c-hsc", "Split da UTI parou de gelar", "2026-12-15T08:20", { urgenciaCliente: "URGENTE", motivoUrgenciaCliente: "Paciente internado", prioridade: "URGENTE", tipoOsId: "to-cor" });
  await chamado(402, "c-hsc", "Barulho no split da recepção", "2026-12-14T16:10");
  await chamado(403, "c-pao", "Câmara fria descongelando", "2026-12-15T09:10");
  await chamado(404, "c-bp1", "Ar do caixa pingando", "2026-12-14T11:30");
  await chamado(405, "c-bp2", "Ar da entrada não liga", "2026-12-13T18:00");
  await chamado(407, "c-rest", "Cassete do salão com cheiro ruim", "2026-12-14T14:45");
  await chamado(406, "c-esc", "Ar da sala 5 pingando", "2026-12-14T09:00", {
    status: "AGENDADA", atividades: { create: [{ id: "os406-v", ...e1, titulo: "Atendimento do chamado OS-406", tecnicoId: "t-rafael", dataAgendada: hora("2026-12-16T09:00"), status: "AGENDADA" }] },
  });
  await prisma.ordemServico.create({ data: { id: "osx", empresaId: "e2", numero: "OS-403", clienteId: "x-hsc", unidadeId: "x-un", criadoPorId: "u-e2", descricao: "SIGILOSO", origem: "PORTAL_CLIENTE", status: "AGUARDANDO_ATENDIMENTO" } });
}
