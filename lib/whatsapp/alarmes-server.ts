/**
 * ATENDIMENTO WHATSAPP (PR 5) — os ALARMES no servidor: quais conversas estão em alarme agora, as contagens do sino e
 * das Pendências, e o aviso no celular de quem é responsável. As regras (horário comercial, o que é alarme) moram em
 * ./alarmes; as preferências da empresa, em ./preferencias (coluna `config` da conta).
 *
 *  - Quem vê: as mesmas conversas da tela de Atendimento (quem atende: as sem dono e as suas; quem vê todas: todas).
 *  - Quem é avisado no celular: o DONO da conversa; sem dono, quem atende (a fila é de todos eles). Uma vez por alarme:
 *    a chave do aviso leva a mensagem do cliente (ou a abertura do atendimento) que começou a contar.
 *  - Empresa com o módulo desligado, sem número ou com o número desconectado: nenhum alarme.
 */
import { prisma } from "@/lib/prisma";
import { temModulo } from "@/lib/modulos/servidor";
import { jornadaDaEmpresa } from "@/lib/atendimento/prazo-server";
import type { Jornada } from "@/lib/atendimento/prazo";
import { alarmesDaConversa, desdeNoMaximo, type TipoAlarme } from "./alarmes";
import { filtroDeVisibilidade, type PapelAtendimento } from "./atendimento";
import { contaDaEmpresa } from "./conta-server";
import { lerPreferencias, type PreferenciasAtendimento } from "./preferencias";
import { formatarTelefone } from "./telefone";

/** O máximo de conversas olhadas por vez (o corte grosso do banco já deixa só as candidatas) */
export const LIMITE_CANDIDATAS = 500;

export interface AlarmeConversa {
  conversaId: string;
  atendenteId: string | null;
  tipo: TipoAlarme;
  desde: Date;
  limite: Date;
  /** Os minutos da empresa para este alarme (o texto do aviso) */
  minutos: number;
  titulo: string;
}

/** As preferências e a jornada da empresa, e a conta (null = sem número, desconectado ou módulo desligado) */
export async function contextoDosAlarmes(empresaId: string): Promise<{ contaId: string; prefs: PreferenciasAtendimento; jornada: Jornada } | null> {
  const conta = await contaDaEmpresa(empresaId);
  if (!conta || !conta.ativo || !(await temModulo(empresaId, "whatsapp"))) return null;
  return { contaId: conta.id, prefs: lerPreferencias(conta.config), jornada: await jornadaDaEmpresa(prisma, empresaId) };
}

/**
 * As conversas em alarme agora, entre as que a pessoa vê (`papel`; sem papel = todas: o aviso no celular). Mais antigas
 * primeiro. Cada conversa pode estar nos dois alarmes.
 */
export async function alarmesAbertos(empresaId: string, agora: Date = new Date(), papel?: PapelAtendimento | null): Promise<AlarmeConversa[]> {
  const vis = papel ? filtroDeVisibilidade(papel) : {};
  if (!vis) return [];
  const ctx = await contextoDosAlarmes(empresaId);
  if (!ctx) return [];
  const { semRespostaMin, semOsMin } = ctx.prefs.alarmes;
  const ors: Record<string, unknown>[] = [];
  if (semRespostaMin != null) ors.push({ ultimaEntradaEm: { not: null, lte: desdeNoMaximo(semRespostaMin, agora) } });
  if (semOsMin != null) ors.push({ abertaEm: { lte: desdeNoMaximo(semOsMin, agora) } });
  if (!ors.length) return [];

  const linhas = await prisma.whatsappConversa.findMany({
    where: { empresaId, contaId: ctx.contaId, situacao: "ABERTA", AND: [vis, { OR: ors }] },
    select: {
      id: true, situacao: true, atendenteId: true, ultimaEntradaEm: true, ultimaSaidaEm: true, abertaEm: true, telefone: true, nomePerfil: true,
      cliente: { select: { nome: true, nomeFantasia: true } },
      // Só conta a OS ou o orçamento ligado NESTE atendimento (o de um atendimento antigo não resolve o de agora)
      vinculos: { select: { criadoEm: true }, orderBy: { criadoEm: "desc" }, take: 1 },
    },
    orderBy: { abertaEm: "asc" },
    take: LIMITE_CANDIDATAS,
  });
  const out: AlarmeConversa[] = [];
  for (const c of linhas) {
    const temOs = !!c.vinculos[0] && c.vinculos[0].criadoEm.getTime() >= c.abertaEm.getTime();
    const titulo = c.cliente ? c.cliente.nomeFantasia?.trim() || c.cliente.nome : c.nomePerfil?.trim() || formatarTelefone(c.telefone);
    for (const a of alarmesDaConversa({ ...c, temOs }, ctx.prefs.alarmes, ctx.jornada, agora)) {
      out.push({ conversaId: c.id, atendenteId: c.atendenteId, tipo: a.tipo, desde: a.desde, limite: a.limite, minutos: (a.tipo === "SEM_RESPOSTA" ? semRespostaMin : semOsMin)!, titulo });
    }
  }
  return out.sort((a, b) => a.limite.getTime() - b.limite.getTime());
}

export interface ContagemAlarmesWhatsapp {
  whatsappSemResposta: number;
  /** A conversa do alarme mais recente (o toque abre ela quando é uma só; a assinatura do "lido" do sino) */
  whatsappSemRespostaId: string | null;
  whatsappSemOs: number;
  whatsappSemOsId: string | null;
}

export const SEM_ALARMES_WHATSAPP: ContagemAlarmesWhatsapp = { whatsappSemResposta: 0, whatsappSemRespostaId: null, whatsappSemOs: 0, whatsappSemOsId: null };

/** As contagens do sino e das Pendências para quem pergunta (as conversas que ele vê) */
export async function contarAlarmesWhatsapp(empresaId: string, papel: PapelAtendimento, agora: Date = new Date()): Promise<ContagemAlarmesWhatsapp> {
  if (!papel.atender && !papel.verTodas) return SEM_ALARMES_WHATSAPP;
  const lista = await alarmesAbertos(empresaId, agora, papel);
  const ultimo = (t: TipoAlarme) => lista.filter((a) => a.tipo === t).at(-1)?.conversaId ?? null;
  return {
    whatsappSemResposta: lista.filter((a) => a.tipo === "SEM_RESPOSTA").length,
    whatsappSemRespostaId: ultimo("SEM_RESPOSTA"),
    whatsappSemOs: lista.filter((a) => a.tipo === "SEM_OS").length,
    whatsappSemOsId: ultimo("SEM_OS"),
  };
}

/** Os ids das conversas em alarme que a pessoa vê (o filtro "Em alarme" da tela) */
export async function idsEmAlarme(empresaId: string, papel: PapelAtendimento, agora: Date = new Date()): Promise<string[]> {
  return [...new Set((await alarmesAbertos(empresaId, agora, papel)).map((a) => a.conversaId))];
}
