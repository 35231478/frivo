/**
 * PORTAL, RODADA 3 (PR 1): a leitura das OS do cliente para o Início e os Chamados (um jeito só). As regras ficam em
 * lib/portal/inicio.ts; aqui, o que vem do banco.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, chaveDiaCivil, diaCivilPassou, horaBR } from "@/lib/fuso";
import { nomeDoEquipamento } from "@/lib/equipamento-descricao";
import { estadoParaOCliente, naturezaDaOs, ondeDoServico, servicoParaOCliente, temHoraMarcada, visitaDaOs, type OsDoPortal } from "@/lib/portal/inicio";

/**
 * Os tipos de OS que, nesta empresa, são de VISITA programada: os da recorrência dos contratos e os do cronograma do
 * PMOC. Vem da configuração da própria empresa (nada fixo no código).
 */
export async function tiposDeVisitaProgramada(empresaId: string): Promise<Set<string>> {
  const tipos = await prisma.tipoOs.findMany({
    where: { empresaId, OR: [{ contratosRecorrencia: { some: { empresaId } } }, { pmocCronogramas: { some: {} } }] },
    select: { id: true },
  });
  return new Set(tipos.map((t) => t.id));
}

/** O que o portal lê de cada OS para dar a natureza, o título e o estado */
export const SELECT_OS_PORTAL = {
  id: true, numero: true, chamadoNumero: true, descricao: true, status: true, origem: true, periodoRecorrencia: true,
  criadoEm: true, previsaoConclusao: true,
  unidade: { select: { id: true, nome: true } },
  tipoProblema: { select: { nome: true } },
  equipamento: { select: { nome: true, tipo: true, marca: true, modelo: true, capacidade: true, tipoEquipamento: { select: { nome: true } } } },
  atividades: {
    where: { status: { not: "CANCELADA" as const } }, orderBy: { criadoEm: "asc" as const },
    select: {
      tipoOsId: true, tipoOs: { select: { nome: true } }, equipamentos: { select: { equipamentoId: true } },
      // A hora da visita (só quando marcada de verdade)
      dataAgendada: true, semHorario: true, iniciadaEm: true,
    },
  },
  pmocExecucoes: { select: { equipamentoId: true } },
} satisfies Prisma.OrdemServicoSelect;

export type OsLidaPortal = Prisma.OrdemServicoGetPayload<{ select: typeof SELECT_OS_PORTAL }>;

/** A OS lida, como o portal mostra: natureza, serviço, onde e estado */
export function osDoPortal(o: OsLidaPortal, tiposDeVisita: ReadonlySet<string>, agora: Date = new Date()): OsDoPortal {
  const tipoOsIds = o.atividades.map((a) => a.tipoOsId).filter((t): t is string => !!t);
  const equipamentos = new Set([...o.pmocExecucoes.map((e) => e.equipamentoId), ...o.atividades.flatMap((a) => a.equipamentos.map((e) => e.equipamentoId))]);
  const visitaPassou = !!o.previsaoConclusao && diaCivilPassou(o.previsaoConclusao, agora);
  // A previsão é um dia civil (meia-noite UTC): lida como instante, caía na véspera (a Agenda mostrava o dia certo)
  const diaVisita = o.previsaoConclusao ? chaveDiaCivil(o.previsaoConclusao) : null;
  // A hora só quando a atividade tem hora marcada e é do mesmo dia da visita da OS (nunca uma hora de outro dia)
  const atividade = visitaDaOs(o.atividades, agora);
  const visitaHora = temHoraMarcada(atividade) && chaveDiaBR(atividade.dataAgendada) === diaVisita ? horaBR(atividade.dataAgendada) : null;
  return {
    id: o.id,
    numero: o.chamadoNumero ?? o.numero,
    natureza: naturezaDaOs({ origem: o.origem, periodoRecorrencia: o.periodoRecorrencia, temExecucaoPmoc: o.pmocExecucoes.length > 0, tipoOsIds }, tiposDeVisita),
    servico: servicoParaOCliente({ tipos: o.atividades.map((a) => a.tipoOs?.nome), tipoProblema: o.tipoProblema?.nome, descricao: o.descricao }),
    onde: ondeDoServico({ unidade: o.unidade?.nome ?? null, equipamento: o.equipamento ? nomeDoEquipamento(o.equipamento) : null, equipamentos: equipamentos.size }),
    localId: o.unidade?.id ?? null,
    status: o.status,
    estado: estadoParaOCliente(o.status, visitaPassou),
    visita: diaVisita,
    visitaHora,
    visitaPassou,
    aberto: chaveDiaBR(o.criadoEm),
    descricao: o.descricao.split("\n")[0],
  };
}
