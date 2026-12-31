/**
 * Abertura de OS — o que toda OS nova precisa, venha da tela "Nova OS" ou do "Gerar OS" do
 * orçamento aprovado: quem executa (obrigatório) e o veículo na 1ª atividade, e o número
 * OS-AAAA-NNNN. A empresa vem sempre de quem chama (sessão).
 */
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ErroTecnicos, MSG_SEM_EXECUTOR, avisarTecnicosDaNova, lerDefinicao, lerVeiculo, resolverTecnicos, resolverVeiculo, tecnicosAoCriar } from "@/lib/atividade-tecnicos";
import { proximoNumero } from "@/lib/numeracao-server";
import { meioDiaBR } from "@/lib/fuso";
import { OBSERVACAO_MAX } from "@/lib/os/ficha/editar-atividade";
import { MSG_AGENDAR_SEM_HORARIO } from "@/lib/calendario/hora-padrao";

/** 1ª atividade da OS — é nela que fica QUEM EXECUTA (obrigatório) e o veículo. */
export const execucaoSchema = z.object({
  titulo: z.string().optional(),
  tipoOsId: z.string().optional().nullable(),
  dataAgendada: z.string().optional().nullable(),
  /**
   * Agenda (anotação do Edione, 07/12): agendar exige horário. Um dia "sem horário" vindo da tela é recusado
   * (MSG_AGENDAR_SEM_HORARIO); o campo da hora já vem com a hora padrão da empresa. As visitas que o cronograma do
   * PMOC e a obra geram só pelo dia continuam "sem horário" (não passam por aqui) e ficam em "A definir horário".
   */
  semHorario: z.boolean().optional().nullable(),
  duracaoMin: z.number().int().positive().optional().nullable(),
  /** Nova OS (como no Field): a observação e a classificação da atividade, já na abertura */
  observacao: z.string().trim().max(OBSERVACAO_MAX).optional().nullable(),
  classificacaoId: z.string().optional().nullable(),
  /** false = não manda "Nova OS para você" (a caixa do cartão do chat). Ausente, como na tela: manda */
  avisarTecnicos: z.boolean().optional(),
});

/**
 * O instante e a marca "sem horário" da 1ª atividade: com `semHorario` e um dia, o meio-dia de Brasília desse dia;
 * sem `semHorario`, o instante que veio (com a hora escolhida). Sem data, nada.
 */
export function agendaDaAbertura(dataAgendada: Date | null, semHorario: boolean | null | undefined): { dataAgendada: Date | null; semHorario: boolean } {
  if (!dataAgendada) return { dataAgendada: null, semHorario: false };
  return semHorario ? { dataAgendada: meioDiaBR(dataAgendada), semHorario: true } : { dataAgendada, semHorario: false };
}

export interface ExecucaoPreparada {
  titulo: string;
  tipoOsId: string | null;
  /** Prazo de execução padrão do tipo de OS, em dias a partir do dia agendado (null = sem padrão) */
  prazoExecucaoDias: number | null;
  dataAgendada: Date | null;
  /** O dia sem hora marcada (a atividade nasce "sem horário"). Ausente = com a hora de `dataAgendada`. */
  semHorario?: boolean;
  duracaoMin: number | null;
  observacao?: string | null;
  classificacaoId?: string | null;
  /** `autor`: o colaborador que abre a OS para ele mesmo, no app (não recebe "Nova OS para você") */
  tecnicos: Awaited<ReturnType<typeof resolverTecnicos>> & { autor?: string };
  veiculoId: string | null;
  /** false = quem executa não recebe "Nova OS para você" */
  avisarTecnicos?: boolean;
}

/** Valida o bloco `execucao` do corpo (tipo de OS, data, equipe/colaboradores, veículo) contra a empresa. */
export async function prepararExecucao(empresaId: string, exec: unknown): Promise<{ erro: string } | { execucao: ExecucaoPreparada }> {
  const parsed = execucaoSchema.safeParse(exec ?? {});
  const def = lerDefinicao(exec);
  if (!exec || !parsed.success || !def) return { erro: MSG_SEM_EXECUTOR };
  const tipoOsId = parsed.data.tipoOsId || null;
  // As conferências só dependem do que veio no corpo: as leituras saem juntas, e as recusas seguem na ordem de sempre
  const classificacaoId = parsed.data.classificacaoId || null;
  const comErro = <T,>(p: Promise<T>) => p.then((v) => ({ v }), (e: unknown) => ({ e }));
  const pedidoVeiculo = lerVeiculo(exec);
  const [tipoOs, classificacao, tecnicosLidos, veiculoLido] = await Promise.all([
    tipoOsId ? prisma.tipoOs.findFirst({ where: { id: tipoOsId, empresaId }, select: { id: true, nome: true, prazoExecucaoDias: true } }) : null,
    classificacaoId ? prisma.classificacaoAtividade.findFirst({ where: { id: classificacaoId, empresaId, ativo: true }, select: { id: true } }) : null,
    comErro(resolverTecnicos(empresaId, def, tipoOsId, { exigir: true })),
    // O veículo escolhido não depende de quem executa; o não informado, sim (puxa o da equipe ou o do responsável)
    pedidoVeiculo ? comErro(resolverVeiculo(empresaId, pedidoVeiculo, { responsavel: null, equipeId: null })) : null,
  ]);
  if (tipoOsId && !tipoOs) return { erro: "Tipo de OS inválido. Escolha outro." };
  if (classificacaoId && !classificacao) return { erro: "Classificação inválida. Atualize a página e tente de novo." };
  const lida = parsed.data.dataAgendada ? new Date(parsed.data.dataAgendada) : null;
  if (lida && Number.isNaN(lida.getTime())) return { erro: "Data agendada inválida. Confira o campo." };
  if (lida && parsed.data.semHorario) return { erro: MSG_AGENDAR_SEM_HORARIO };
  const { dataAgendada, semHorario } = agendaDaAbertura(lida, parsed.data.semHorario);
  try {
    if ("e" in tecnicosLidos) throw tecnicosLidos.e;
    const tecnicos = tecnicosLidos.v;
    if (veiculoLido && "e" in veiculoLido) throw veiculoLido.e;
    const veiculoId = veiculoLido ? veiculoLido.v : await resolverVeiculo(empresaId, pedidoVeiculo, tecnicos);
    return {
      execucao: {
        titulo: parsed.data.titulo?.trim() || tipoOs?.nome || "Atendimento",
        tipoOsId, prazoExecucaoDias: tipoOs?.prazoExecucaoDias ?? null, dataAgendada, semHorario, duracaoMin: parsed.data.duracaoMin ?? null, tecnicos, veiculoId,
        observacao: parsed.data.observacao || null, classificacaoId, ...(parsed.data.avisarTecnicos === false && { avisarTecnicos: false }),
      },
    };
  } catch (e) {
    if (e instanceof ErroTecnicos) return { erro: e.message };
    throw e;
  }
}

/**
 * Próximo número da OS (OS-AAAA-NNNN) pelo contador da empresa (Configurações › Numeração de
 * documentos), sob trava e dentro da transação de quem grava: numeração contínua, nunca duplica.
 * `ano` = o de hoje em Brasília ou o da competência (OS recorrente).
 */
export const proximoNumeroOs = (tx: Prisma.TransactionClient, empresaId: string) => proximoNumero(tx, empresaId, "os");

/** Cria a 1ª atividade (agendada) com quem executa; devolve o id dela. `osComTipo`: a OS já nasceu com o tipo (não há o que preencher nela). */
export async function criarPrimeiraAtividade(tx: Prisma.TransactionClient, empresaId: string, ordemServicoId: string, e: ExecucaoPreparada, op: { osComTipo?: boolean; /** o que já foi feito: as horas reais */ feito?: { inicio: Date; fim: Date } } = {}) {
  const atividade = await tx.atividadeOs.create({
    data: {
      empresaId, ordemServicoId, tipoOsId: e.tipoOsId, titulo: e.titulo,
      ...tecnicosAoCriar(e.tecnicos), veiculoId: e.veiculoId, dataAgendada: e.dataAgendada, duracaoMin: e.duracaoMin,
      observacao: e.observacao ?? null, classificacaoId: e.classificacaoId ?? null,
      // só o dia, sem hora escolhida: a tela mostra "sem horário" (nunca uma hora inventada)
      semHorario: !!e.semHorario && !!e.dataAgendada,
      status: "AGENDADA",
      ...(op.feito && { iniciadaEm: op.feito.inicio, concluidaEm: op.feito.fim }),
    },
    select: { id: true },
  });
  if (e.avisarTecnicos !== false) avisarTecnicosDaNova(atividade.id, e.tecnicos);
  // A OS leva o tipo da 1ª atividade (orçamento, obra, ocorrência); quem já nasceu com tipo fica como está
  if (e.tipoOsId && !op.osComTipo) await tx.ordemServico.updateMany({ where: { id: ordemServicoId, empresaId, tipoOsId: null }, data: { tipoOsId: e.tipoOsId } });
  return atividade.id;
}
