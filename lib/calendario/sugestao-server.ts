/**
 * As SUGESTÕES da gaveta "Editar OS" (servidor): o horário da visita e o prazo para finalizar. Só leitura —
 * nada aqui grava; a gaveta mostra "Usar …" e só vale quando a pessoa clica e salva. Tudo filtrado pela
 * empresa da sessão. As regras estão em lib/calendario/sugestao-horario.ts e lib/os/sugestao-prazo.ts.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { chaveDiaBR, inicioDiaBR, partesBR } from "@/lib/fuso";
import { expedienteDoDia } from "@/lib/atendimento/prazo";
import { jornadaDaEmpresa } from "@/lib/atendimento/prazo-server";
import { sugerirHorario, type SugestaoDeHorario } from "@/lib/calendario/sugestao-horario";
import { AMOSTRAS_MAX, mediaDeExecucao, somarDiasIso, sugerirPrazo, type SugestaoDePrazo } from "@/lib/os/sugestao-prazo";

type Db = Prisma.TransactionClient | typeof prisma;

const minutosBR = (d: Date) => { const p = partesBR(d); return p.hora * 60 + p.minuto; };

/**
 * As OUTRAS visitas com hora marcada destes técnicos (responsável ou na equipe) no intervalo — o que ocupa a agenda
 * deles. A visita "sem horário" não ocupa hora nenhuma; a cancelada, nada. Usada pela sugestão de horário da gaveta e
 * pelo conflito do arrastar da Linha do tempo (lib/linha-do-tempo/regras › conflitosNoHorario).
 */
export async function visitasDosTecnicosNoDia(db: Db, empresaId: string, tecnicos: string[], dia: { gte: Date; lt: Date }, excetoAtividadeId?: string) {
  if (!tecnicos.length) return [];
  return db.atividadeOs.findMany({
    where: {
      empresaId, ...(excetoAtividadeId && { id: { not: excetoAtividadeId } }), status: { not: "CANCELADA" }, semHorario: false,
      dataAgendada: dia,
      OR: [{ tecnicoId: { in: tecnicos } }, { tecnicosEquipe: { some: { tecnicoId: { in: tecnicos } } } }],
    },
    select: {
      id: true, dataAgendada: true, duracaoMin: true, tecnicoId: true, tecnicosEquipe: { select: { tecnicoId: true } },
      ordemServico: { select: { numero: true, unidade: { select: { latitude: true, longitude: true } } } },
    },
    orderBy: { dataAgendada: "asc" },
  });
}

/**
 * O horário sugerido para a visita `atividadeId` (da OS `osId`, na empresa) no dia "AAAA-MM-DD". null = a
 * atividade não é desta OS/empresa, ou não há horário livre no expediente daquele dia.
 */
export async function sugestaoDeHorario(db: Db, empresaId: string, osId: string, atividadeId: string, dia: string, agora = new Date()): Promise<SugestaoDeHorario | null> {
  const atividade = await db.atividadeOs.findFirst({
    where: { id: atividadeId, ordemServicoId: osId, empresaId },
    select: {
      id: true, tecnicoId: true, duracaoMin: true,
      tecnicosEquipe: { select: { tecnicoId: true } },
      ordemServico: { select: { unidade: { select: { latitude: true, longitude: true } } } },
    },
  });
  if (!atividade) return null;
  const [ano, mes, d] = dia.split("-").map(Number);
  const inicio = inicioDiaBR(ano, mes - 1, d), fim = inicioDiaBR(ano, mes - 1, d + 1);
  const jornada = await jornadaDaEmpresa(db, empresaId);
  const expediente = expedienteDoDia(jornada, dia);

  const tecnicos = [...new Set([atividade.tecnicoId, ...atividade.tecnicosEquipe.map((t) => t.tecnicoId)].filter((x): x is string => !!x))];
  // As outras visitas do(s) técnico(s) no dia, com hora marcada (a "sem horário" não ocupa hora nenhuma)
  const outras = await visitasDosTecnicosNoDia(db, empresaId, tecnicos, { gte: inicio, lt: fim }, atividade.id);

  const u = atividade.ordemServico.unidade;
  return sugerirHorario({
    expediente,
    duracaoMin: atividade.duracaoMin,
    local: u ? { lat: u.latitude, lng: u.longitude } : null,
    comTecnico: tecnicos.length > 0,
    // Hoje: nunca um horário que já passou
    aPartirDeMin: chaveDiaBR(agora) === dia ? minutosBR(agora) : null,
    visitas: outras.filter((o) => o.dataAgendada).map((o) => ({
      inicioMin: minutosBR(o.dataAgendada!),
      duracaoMin: o.duracaoMin,
      local: o.ordemServico.unidade ? { lat: o.ordemServico.unidade.latitude, lng: o.ordemServico.unidade.longitude } : null,
    })),
  });
}

/**
 * O prazo em dias que o tipo de OS sugere: a média das últimas OS concluídas do mesmo tipo na empresa (≥ 3),
 * senão o prazo padrão do tipo. null = tipo de outra empresa, ou sem média e sem padrão.
 */
export async function sugestaoDePrazo(db: Db, empresaId: string, tipoOsId: string): Promise<SugestaoDePrazo | null> {
  const tipo = await db.tipoOs.findFirst({ where: { id: tipoOsId, empresaId }, select: { prazoExecucaoDias: true } });
  if (!tipo) return null;
  const concluidas = await db.ordemServico.findMany({
    where: { empresaId, status: "CONCLUIDA", dataConclusao: { not: null }, atividades: { some: { tipoOsId } } },
    select: { dataInicio: true, dataConclusao: true, atividades: { where: { status: { not: "CANCELADA" }, dataAgendada: { not: null } }, select: { dataAgendada: true } } },
    orderBy: { dataConclusao: "desc" },
    take: AMOSTRAS_MAX,
  });
  const amostras = concluidas.map((o) => {
    const dias = o.atividades.map((a) => a.dataAgendada!.getTime());
    return { inicio: dias.length ? new Date(Math.min(...dias)) : o.dataInicio, fim: o.dataConclusao };
  });
  return sugerirPrazo({ media: mediaDeExecucao(amostras), diasDoTipo: tipo.prazoExecucaoDias });
}

export interface SugestoesDaGaveta {
  hora: { hora: string; motivo: string } | null;
  prazo: { dias: number; data: string | null; motivo: string } | null;
}

/** As duas sugestões da gaveta, para a OS da empresa. null = a OS não existe nesta empresa. */
export async function sugestoesDaGaveta(db: Db, empresaId: string, osId: string, o: { atividadeId?: string | null; dia: string }, agora = new Date()): Promise<SugestoesDaGaveta | null> {
  const os = await db.ordemServico.findFirst({
    where: { id: osId, empresaId },
    select: { id: true, atividades: { where: { tipoOsId: { not: null } }, select: { id: true, tipoOsId: true }, orderBy: { criadoEm: "asc" } } },
  });
  if (!os) return null;
  // O tipo: o da visita aberta na gaveta; sem visita, o da 1ª atividade com tipo
  const tipoOsId = (o.atividadeId && os.atividades.find((a) => a.id === o.atividadeId)?.tipoOsId) || os.atividades[0]?.tipoOsId || null;
  const [hora, prazo] = await Promise.all([
    o.atividadeId ? sugestaoDeHorario(db, empresaId, osId, o.atividadeId, o.dia, agora) : Promise.resolve(null),
    tipoOsId ? sugestaoDePrazo(db, empresaId, tipoOsId) : Promise.resolve(null),
  ]);
  return {
    hora: hora ? { hora: hora.hora, motivo: hora.motivo } : null,
    prazo: prazo ? { dias: prazo.dias, data: somarDiasIso(o.dia, prazo.dias), motivo: prazo.motivo } : null,
  };
}
