/**
 * Atividade esquecida em andamento — lado do banco. As regras são as puras de lib/tecnico/andamento.ts.
 *  - o que o aparelho precisa para avisar sem sinal: o limite da empresa e a jornada (fim do expediente);
 *  - a ÚLTIMA GRAVAÇÃO da atividade (base do término sugerido quando o técnico esqueceu de concluir);
 *  - a contagem do sino do gestor (em andamento há mais do limite, ou desde outro dia).
 */
import { comEscopo, daOs } from "@/lib/escopo/proprios";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { jornadaDaEmpresa } from "@/lib/atendimento/prazo-server";
import { limiteHoras, ultimaDe } from "@/lib/tecnico/andamento";
import { MOTIVO_REABERTA } from "@/lib/pausas/regras";
import type { AndamentoRetrato } from "@/lib/tecnico/offline/tipos";

/** O limite e a jornada da empresa (o mesmo para a lista do dia e para cada retrato). */
export async function andamentoDaEmpresa(empresaId: string): Promise<Omit<AndamentoRetrato, "ultimaGravacaoEm">> {
  const [config, jornada] = await Promise.all([
    prisma.configuracao.findUnique({ where: { empresaId }, select: { appAlertaAndamentoHoras: true } }),
    jornadaDaEmpresa(prisma, empresaId),
  ]);
  return { limiteHoras: limiteHoras(config?.appAlertaAndamentoHoras), jornada };
}

/** A última gravação da execução: resposta, foto, equipamento atendido, serviço extra, foto do serviço ou material. */
export async function ultimaGravacao(atividadeId: string): Promise<Date | null> {
  const maior = (r: { _max: Record<string, Date | null> }) => Object.values(r._max)[0] ?? null;
  const datas = await Promise.all([
    prisma.checklistResposta.aggregate({ where: { atividadeId }, _max: { respondidoEm: true } }).then(maior),
    prisma.fotoAtendimento.aggregate({ where: { atividadeId }, _max: { criadoEm: true } }).then(maior),
    prisma.atividadeEquipamento.aggregate({ where: { atividadeId }, _max: { feitoEm: true } }).then(maior),
    prisma.servicoAdicional.aggregate({ where: { atividadeId }, _max: { criadoEm: true } }).then(maior),
    prisma.osAnexo.aggregate({ where: { atividadeId }, _max: { criadoEm: true } }).then(maior),
    prisma.atividadeMaterial.aggregate({ where: { atividadeId, removidoEm: null }, _max: { atualizadoEm: true } }).then(maior),
  ]);
  return ultimaDe(datas);
}

export async function andamentoParaRetrato(empresaId: string, atividadeId: string): Promise<AndamentoRetrato> {
  const [base, ultima] = await Promise.all([andamentoDaEmpresa(empresaId), ultimaGravacao(atividadeId)]);
  return { ...base, ultimaGravacaoEm: ultima?.toISOString() ?? null };
}

/**
 * Sino do gestor: atividades EM ANDAMENTO há mais do limite da empresa (as antigas, sem início gravado, pela hora
 * agendada). Devolve a contagem e a OS da mais antiga (o link do aviso).
 */
/**
 * O filtro das atividades ESQUECIDAS em andamento (a mesma regra do sino e do push): passou do limite da empresa
 * (as antigas, sem início gravado, pela hora agendada).
 */
export async function whereAtividadesEsquecidas(empresaId: string, agora: Date = new Date()): Promise<Prisma.AtividadeOsWhereInput> {
  const { limiteHoras: horas } = await andamentoDaEmpresa(empresaId);
  // Antes deste instante = passou do limite. 24/12: a que só atravessou a meia-noite (a câmara fria das 22h) não está
  // esquecida; antes, à 0h o técnico e o escritório recebiam o aviso no meio do atendimento
  const corte = new Date(agora.getTime() - horas * 3_600_000);
  return {
    empresaId, status: "EM_ANDAMENTO", concluidaEm: null, // com o término informado (o que já foi feito), nada está correndo
    // A OS cancelada com a visita ainda em andamento não tem o que cobrar: ninguém consegue encerrá-la pelo app
    AND: [{ ordemServico: { status: { not: "CANCELADA" } } }],
    // D1: pausada não está "esquecida" (o relógio está parado; o impedimento tem aviso próprio)
    // OS reaberta: o início antigo fica (é a base das horas), e o limite conta a partir da retomada
    pausas: { none: { OR: [{ fim: null }, { motivo: MOTIVO_REABERTA, fim: { gte: corte } }] } },
    OR: [{ iniciadaEm: { lt: corte } }, { iniciadaEm: null, dataAgendada: { lt: corte } }],
  };
}

export async function contarAtividadesEsquecidas(empresaId: string, agora: Date = new Date(), escopo: Prisma.OrdemServicoWhereInput = {}): Promise<{ atividadesEsquecidas: number; atividadeEsquecidaOsId: string | null }> {
  const where = comEscopo(await whereAtividadesEsquecidas(empresaId, agora), daOs(escopo)); // COM-1: "Ver só os próprios"
  const [n, primeira] = await Promise.all([
    prisma.atividadeOs.count({ where }),
    prisma.atividadeOs.findFirst({ where, orderBy: [{ iniciadaEm: { sort: "asc", nulls: "first" } }, { dataAgendada: "asc" }], select: { ordemServicoId: true } }),
  ]);
  return { atividadesEsquecidas: n, atividadeEsquecidaOsId: primeira?.ordemServicoId ?? null };
}
