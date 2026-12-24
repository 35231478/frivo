/**
 * PORTAL, RODADA 3 (PR 3): as preventivas do PMOC (as execuções do cronograma) do jeito que a regra de conformidade
 * (lib/portal/conformidade) precisa. Serve ao portal (Equipamentos e Início) e ao relatório mensal do contrato.
 *
 * Toda leitura é da empresa e do cliente pedidos: a OS de outro cliente ou de outra empresa numa execução vale como
 * "sem OS". Só entram as execuções dentro da vigência do plano (como em lib/pmoc-cumprimento).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR } from "@/lib/fuso";
import { dataISO } from "@/lib/pmoc";
import { motivoDaCausaDoCliente, SELECT_CAUSA_DO_CLIENTE } from "@/lib/prazos/cumprimento";
import { ACAO_TOLERANCIA, toleranciaAntesDaTroca, type PreventivaParaConformidade } from "@/lib/portal/conformidade";
import { tipoDoGrupo } from "@/lib/auditoria/trilha";

/** A tolerância da empresa, em dias depois do fim do mês de competência (Configurações › Portal do cliente) */
export async function toleranciaPreventiva(empresaId: string): Promise<number> {
  const c = await prisma.configuracao.findUnique({ where: { empresaId }, select: { preventivaToleranciaDias: true } });
  return c?.preventivaToleranciaDias ?? 0;
}

/**
 * A tolerância do relatório de um mês: encerrado (`fim` já passou), vale a que estava em vigor no fim dele, e a troca
 * feita depois não altera o que o cliente já viu. A primeira troca depois do fim diz qual era; sem troca, a de agora.
 */
export async function toleranciaDoMes(empresaId: string, fim: Date, agora = new Date()): Promise<number> {
  const troca = fim > agora ? null : await prisma.empresaEvento.findFirst({
    where: { empresaId, tipo: tipoDoGrupo("PMOC"), detalhe: { startsWith: ACAO_TOLERANCIA }, criadoEm: { gte: fim } },
    orderBy: { criadoEm: "asc" }, select: { detalhe: true },
  });
  return toleranciaAntesDaTroca(troca?.detalhe ?? null) ?? toleranciaPreventiva(empresaId);
}

export interface PreventivaCarregada extends PreventivaParaConformidade {
  execucaoId: string;
  pmocId: string;
  equipamentoId: string;
  /** O serviço do cronograma ("Manutenção preventiva", "Limpeza de filtros") */
  servico: string;
  osId: string | null;
  osNumero: string | null;
}

const SELECT_EXECUCAO = {
  id: true, pmocId: true, equipamentoId: true, periodo: true, dataPrevista: true,
  pmoc: { select: { dataInicio: true, dataExpiracao: true } },
  cronograma: { select: { tipoOs: { select: { nome: true } } } },
  ordemServico: {
    select: {
      id: true, numero: true, status: true, empresaId: true, clienteId: true, dataConclusao: true, ...SELECT_CAUSA_DO_CLIENTE,
      atividades: {
        where: { status: { not: "CANCELADA" } }, orderBy: { criadoEm: "asc" },
        select: { dataAgendada: true, equipamentos: { select: { equipamentoId: true, feito: true, feitoEm: true, observacao: true } } },
      },
    },
  },
} satisfies Prisma.PmocExecucaoSelect;

/**
 * As execuções dos planos que casam com `onde` (o chamador põe o plano: publicado do cliente, ou do contrato), já na
 * forma da regra. `c`: a empresa e o cliente donos das OS que valem.
 */
export async function carregarPreventivas(onde: Prisma.PmocExecucaoWhereInput, c: { empresaId: string; clienteId: string }): Promise<PreventivaCarregada[]> {
  const linhas = await prisma.pmocExecucao.findMany({ where: onde, select: SELECT_EXECUCAO, orderBy: [{ periodo: "asc" }, { dataPrevista: "asc" }] });
  const saida: PreventivaCarregada[] = [];
  for (const x of linhas) {
    // A vigência é DATE (meia-noite UTC): lida sem o fuso, como no resto do PMOC
    const de = dataISO(x.pmoc.dataInicio)!.slice(0, 7), ate = dataISO(x.pmoc.dataExpiracao)!.slice(0, 7);
    if (x.periodo < de || x.periodo > ate) continue;
    const o = x.ordemServico && x.ordemServico.empresaId === c.empresaId && x.ordemServico.clienteId === c.clienteId ? x.ordemServico : null;
    // As atividades (não canceladas) com este equipamento: a marcação de feito e a data que vale
    const doEquip = (o?.atividades ?? []).map((a) => ({ a, v: a.equipamentos.find((e) => e.equipamentoId === x.equipamentoId) })).filter((y) => !!y.v);
    const marcadas = doEquip.filter((y) => y.v!.feito);
    // O "não atendido" do técnico (sem o feito e com o motivo) não vira manutenção feita (a regra de lib/pmoc-cumprimento)
    const naoAtendido = doEquip.some((y) => !y.v!.feito && !!y.v!.observacao?.trim());
    const concluidaCom = o?.status === "CONCLUIDA" && doEquip.length > 0 && !naoAtendido;
    const feita = marcadas.length > 0 || concluidaCom;
    const feitoEm = marcadas.map((y) => y.v!.feitoEm).filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime())[0] ?? (concluidaCom ? o!.dataConclusao : null);
    // O dia: a agenda da atividade que ainda falta (a mais cedo); senão a da primeira atividade; senão o previsto
    const agenda = doEquip.filter((y) => !y.v!.feito && y.a.dataAgendada).map((y) => y.a.dataAgendada!).sort((a, b) => a.getTime() - b.getTime())[0]
      ?? o?.atividades[0]?.dataAgendada ?? x.dataPrevista;
    saida.push({
      execucaoId: x.id, pmocId: x.pmocId, equipamentoId: x.equipamentoId, servico: x.cronograma.tipoOs.nome,
      osId: o?.id ?? null, osNumero: o?.numero ?? null,
      periodo: x.periodo, dia: chaveDiaBR(agenda), feita, feitaEm: feitoEm ? chaveDiaBR(feitoEm) : null,
      os: !o ? null : o.status === "CONCLUIDA" ? "CONCLUIDA" : o.status === "CANCELADA" ? "CANCELADA" : "ABERTA",
      motivoCliente: o ? motivoDaCausaDoCliente(o) : null,
    });
  }
  return saida;
}
