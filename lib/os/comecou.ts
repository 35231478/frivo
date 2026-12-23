/**
 * A VISITA QUE JÁ COMEÇOU NÃO ESTÁ ATRASADA (decisão do Edione, 23/12/2026) — a regra única do Painel, do sino, das
 * pendências, da Agenda, das listas e dos relatórios: atrasada é a que não começou e passou do dia. A visita iniciada às
 * 23:50 não vira "1 dia de atraso" à meia-noite.
 *
 * Começou:
 *   • a EM ANDAMENTO (a pausada também: a pausa por impedimento e a atividade esquecida têm os avisos delas);
 *   • a AGENDADA para um dia que passou, com o "Cheguei" de ontem ou de hoje. A chegada mais antiga sem início volta a
 *     contar como atraso: ninguém começou o serviço.
 * Módulo sem banco: o mesmo critério para uma linha já lida e para o filtro da consulta.
 */
import type { Prisma } from "@prisma/client";
import { hojeDiaCivil, inicioHojeBR } from "@/lib/fuso";

export interface VisitaLida {
  status: string;
  dataAgendada?: Date | string | null;
  avisosCliente?: { evento: string; registradoEm: Date | string }[];
}

export function visitaComecou(a: VisitaLida, agora: Date = new Date()): boolean {
  if (a.status === "EM_ANDAMENTO") return true;
  if (a.status !== "AGENDADA" || !a.dataAgendada || new Date(a.dataAgendada) >= inicioHojeBR(agora)) return false;
  return (a.avisosCliente ?? []).some((v) => v.evento === "CHEGOU" && new Date(v.registradoEm) >= inicioHojeBR(agora, -1));
}

/** A AGENDADA com a chegada que atravessou a meia-noite, como filtro do banco */
export const whereChegouSemIniciar = (agora: Date) => ({
  status: "AGENDADA" as const,
  dataAgendada: { lt: inicioHojeBR(agora) },
  avisosCliente: { some: { evento: "CHEGOU", registradoEm: { gte: inicioHojeBR(agora, -1) } } },
}) satisfies Prisma.AtividadeOsWhereInput;

/** `visitaComecou` como filtro do banco */
export const whereVisitaComecou = (agora: Date) => ({
  OR: [{ status: "EM_ANDAMENTO" as const }, whereChegouSemIniciar(agora)],
}) satisfies Prisma.AtividadeOsWhereInput;

/** Os toques que o escritório lê de cada visita: os de hoje e o "Cheguei" de ontem, que pode ter atravessado a meia-noite */
export const whereToquesDaVisita = (agora: Date = new Date()) => ({
  OR: [{ dia: hojeDiaCivil(agora) }, { evento: "CHEGOU", registradoEm: { gte: inicioHojeBR(agora, -1) } }],
}) satisfies Prisma.AtividadeAvisoWhereInput;

/** O que a consulta precisa trazer de cada atividade para `visitaComecou` */
export const SELECT_COMECOU = {
  status: true, dataAgendada: true,
  avisosCliente: { where: { evento: "CHEGOU" }, orderBy: { registradoEm: "desc" }, take: 1, select: { evento: true, registradoEm: true } },
} satisfies Prisma.AtividadeOsSelect;
