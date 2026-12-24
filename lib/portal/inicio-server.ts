/**
 * PORTAL, RODADA 3 (PR 1): a leitura das OS do cliente para o Início e os Chamados (um jeito só). As regras ficam em
 * lib/portal/inicio.ts; aqui, o que vem do banco.
 */
import type { Prisma } from "@prisma/client";
import type { EscopoDasOs } from "@/lib/portal-server";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, chaveDiaCivil, diaCivilPassou, horaBR } from "@/lib/fuso";
import { nomeNoPortal } from "@/lib/equipamento-descricao";
import { mostrarEspecialidades } from "@/lib/relatorio-os/dados";
import { textoTecnicosDaOs } from "@/lib/atividade-equipe";
import { caminhoValendo, ESTADO_A_CAMINHO, estadoParaOCliente, naturezaDaOs, ondeDoServico, servicoParaOCliente, temHoraMarcada, visitaDaOs, type OsDoPortal } from "@/lib/portal/inicio";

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
      dataAgendada: true, semHorario: true, iniciadaEm: true,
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
  const visitaPassou = !!o.previsaoConclusao && diaCivilPassou(o.previsaoConclusao, agora);
  // A previsão é um dia civil (meia-noite UTC): lida como instante, caía na véspera (a Agenda mostrava o dia certo)
  const diaVisita = o.previsaoConclusao ? chaveDiaCivil(o.previsaoConclusao) : null;
  // A hora só quando a atividade tem hora marcada e é do mesmo dia da visita da OS (nunca uma hora de outro dia)
  const atividade = visitaDaOs(o.atividades, agora);
  const visitaHora = temHoraMarcada(atividade) && chaveDiaBR(atividade.dataAgendada) === diaVisita ? horaBR(atividade.dataAgendada) : null;
  // A atividade que já começou não está mais a caminho; a OS em execução ou encerrada, também não
  const aCaminho = !DEPOIS_DO_CAMINHO.has(o.status) && o.atividades.some((a) => !a.iniciadaEm && caminhoValendo(a.avisosCliente[0]?.registradoEm, agora));
  return {
    id: o.id,
    numero: o.chamadoNumero ?? o.numero,
    natureza: naturezaDaOs({ origem: o.origem, periodoRecorrencia: o.periodoRecorrencia, temExecucaoPmoc: o.pmocExecucoes.length > 0, tipoOsIds }, tiposDeVisita),
    servico: servicoParaOCliente({ tipos: o.atividades.map((a) => a.tipoOs?.nome), tipoProblema: o.tipoProblema?.nome, descricao: o.descricao }),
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

/** Painel (direção A, #607): a última visita, como o Início mostra */
export interface UltimaVisitaPortal {
  id: string;
  numero: string;
  servico: string | null;
  local: string | null;
  /** O dia da conclusão ("AAAA-MM-DD", dia civil de Brasília) */
  dia: string;
  /** Quem atendeu (as especialidades seguem a configuração da empresa: PJ4.2, decisão 8) */
  tecnicos: string | null;
  /** Token do relatório do cliente (null: ainda sem relatório) */
  relatorio: string | null;
}

/**
 * A última OS concluída do cliente (no local escolhido, quando há filtro), com o técnico e o relatório: responde
 * "o que foi feito da última vez?". `escopo` é o de `escopoDasOs` (quem só abre chamados vê só os seus; o Usuário de local, só os dos locais dele).
 */
export async function ultimaVisitaDoCliente(f: {
  empresaId: string; clienteId: string; unidadeId?: string; escopo: EscopoDasOs;
}): Promise<UltimaVisitaPortal | null> {
  const [o, mostrar] = await Promise.all([
    prisma.ordemServico.findFirst({
      where: { empresaId: f.empresaId, clienteId: f.clienteId, unidadeId: f.unidadeId, status: "CONCLUIDA", dataConclusao: { not: null }, ...f.escopo },
      orderBy: { dataConclusao: "desc" },
      select: {
        id: true, numero: true, chamadoNumero: true, descricao: true, dataConclusao: true,
        unidade: { select: { nome: true } }, tipoProblema: { select: { nome: true } }, responsavel: { select: { nome: true } },
        atividades: {
          where: { status: { not: "CANCELADA" } }, orderBy: { criadoEm: "asc" },
          select: {
            tipoOs: { select: { nome: true } },
            tecnico: { select: { nome: true, especialidades: true } },
            tecnicosEquipe: { select: { tecnico: { select: { nome: true, especialidades: true } } }, orderBy: { criadoEm: "asc" } },
          },
        },
        relatorios: { where: { escopo: "GERAL" }, orderBy: { criadoEm: "desc" }, take: 1, select: { tokenPublico: true } },
      },
    }),
    mostrarEspecialidades(f.empresaId),
  ]);
  if (!o?.dataConclusao) return null;
  return {
    id: o.id,
    numero: o.chamadoNumero ?? o.numero,
    servico: servicoParaOCliente({ tipos: o.atividades.map((a) => a.tipoOs?.nome), tipoProblema: o.tipoProblema?.nome, descricao: o.descricao }),
    local: o.unidade?.nome ?? null,
    dia: chaveDiaBR(o.dataConclusao),
    tecnicos: textoTecnicosDaOs(o.atividades, mostrar) ?? o.responsavel?.nome ?? null,
    relatorio: o.relatorios[0]?.tokenPublico ?? null,
  };
}
