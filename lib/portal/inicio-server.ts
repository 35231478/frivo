/**
 * PORTAL, RODADA 3 (PR 1): a leitura das OS do cliente para o Início e os Chamados (um jeito só). As regras ficam em
 * lib/portal/inicio.ts; aqui, o que vem do banco.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { nomeNoPortal } from "@/lib/equipamento-descricao";
import { textoTecnicosDaOs } from "@/lib/atividade-equipe";
import { caminhoValendo, ESTADO_A_CAMINHO, estadoParaOCliente, naturezaDaOs, ondeDoServico, servicoParaOCliente, visitaParaOCliente, type OsDoPortal } from "@/lib/portal/inicio";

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
  equipamento: { select: { nome: true, tipo: true, marca: true, modelo: true, capacidade: true, localizacao: true, tipoEquipamento: { select: { nome: true } } } },
  atividades: {
    where: { status: { not: "CANCELADA" as const } }, orderBy: { criadoEm: "asc" as const },
    select: {
      tipoOsId: true, tipoOs: { select: { nome: true } }, equipamentos: { select: { equipamentoId: true } },
      // A hora da visita (só quando marcada de verdade)
      status: true, dataAgendada: true, semHorario: true, iniciadaEm: true,
      avisosCliente: { where: { evento: "A_CAMINHO" }, orderBy: { registradoEm: "desc" as const }, take: 1, select: { registradoEm: true } },
    },
  },
  pmocExecucoes: { select: { equipamentoId: true } },
} satisfies Prisma.OrdemServicoSelect;

export type OsLidaPortal = Prisma.OrdemServicoGetPayload<{ select: typeof SELECT_OS_PORTAL }>;

const DEPOIS_DO_CAMINHO: ReadonlySet<string> = new Set(["EM_ANDAMENTO", "PAUSADA", "AGUARDANDO_PECA", "CONCLUIDA", "CANCELADA"]);

/** A OS lida, como o portal mostra: natureza, serviço, onde e estado */
export function osDoPortal(o: OsLidaPortal, tiposDeVisita: ReadonlySet<string>, agora: Date = new Date()): OsDoPortal {
  const tipoOsIds = o.atividades.map((a) => a.tipoOsId).filter((t): t is string => !!t);
  const equipamentos = new Set([...o.pmocExecucoes.map((e) => e.equipamentoId), ...o.atividades.flatMap((a) => a.equipamentos.map((e) => e.equipamentoId))]);
  const { dia: diaVisita, hora: visitaHora, passou: visitaPassou } = visitaParaOCliente(o.atividades, o.previsaoConclusao, agora);
  // A atividade que já começou não está mais a caminho; a OS em execução ou encerrada, também não
  const aCaminho = !DEPOIS_DO_CAMINHO.has(o.status) && o.atividades.some((a) => !a.iniciadaEm && caminhoValendo(a.avisosCliente[0]?.registradoEm, agora));
  return {
    id: o.id,
    numero: o.chamadoNumero ?? o.numero,
    natureza: naturezaDaOs({ origem: o.origem, periodoRecorrencia: o.periodoRecorrencia, temExecucaoPmoc: o.pmocExecucoes.length > 0, tipoOsIds }, tiposDeVisita),
    servico: servicoParaOCliente({ tipos: o.atividades.map((a) => a.tipoOs?.nome), tipoProblema: o.tipoProblema?.nome, descricao: o.descricao, origem: o.origem }),
    onde: ondeDoServico({ unidade: o.unidade?.nome ?? null, equipamento: o.equipamento ? nomeNoPortal(o.equipamento) : null, equipamentos: equipamentos.size }),
    localId: o.unidade?.id ?? null,
    status: o.status,
    estado: aCaminho ? ESTADO_A_CAMINHO : estadoParaOCliente(o.status, visitaPassou),
    visita: diaVisita,
    visitaHora,
    visitaPassou: visitaPassou && !aCaminho,
    aCaminho,
    aberto: chaveDiaBR(o.criadoEm),
    descricao: o.descricao.split("\n")[0],
  };
}

/**
 * Quem vem na visita (só os nomes, como na Agenda: decisão 10). A OS já saiu da leitura com o escopo do contato; a
 * empresa e o cliente são conferidos de novo.
 */
export async function quemVemNaVisita(f: { empresaId: string; clienteId: string; osId: string }): Promise<string | null> {
  const o = await prisma.ordemServico.findFirst({
    where: { id: f.osId, empresaId: f.empresaId, clienteId: f.clienteId },
    select: {
      responsavel: { select: { nome: true } },
      atividades: {
        where: { status: { notIn: ["CANCELADA", "CONCLUIDA"] } }, orderBy: { criadoEm: "asc" },
        select: {
          tecnico: { select: { nome: true, especialidades: true } },
          tecnicosEquipe: { select: { tecnico: { select: { nome: true, especialidades: true } } }, orderBy: { criadoEm: "asc" } },
        },
      },
    },
  });
  return o ? textoTecnicosDaOs(o.atividades, false) ?? o.responsavel?.nome ?? null : null;
}
