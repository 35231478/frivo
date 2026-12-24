/**
 * O DIA DO DESPACHANTE (auditoria Field, lote 9): remarcar e trocar o técnico de várias visitas de uma vez, pela
 * lista de Atividades, e avisar o cliente por e-mail. Puro (tela, rota e testes).
 *
 *  - "Remarcar": as visitas escolhidas vão para outro dia; a hora fica a de cada uma, ou uma hora só para todas.
 *  - "Trocar técnico": quem faltou sai e quem cobre entra, no mesmo dia e na mesma hora.
 *  - Cada visita passa pela regra da Linha do tempo (lib/despacho/mover-server): a que já começou, a de OS fechada
 *    ou a com conflito de horário não move e volta com o motivo. O conflito pode ser confirmado depois.
 *  - O técnico recebe o push de sempre ("OS reagendada"; quem entra, "Nova OS"). O cliente recebe o e-mail
 *    "Visita remarcada" só quando a pessoa marca "Avisar os clientes por e-mail" e só se o dia ou a hora mudou.
 */
import type { Prisma } from "@prisma/client";
import { inicioHojeBR } from "@/lib/fuso";

export const ACOES_LOTE_ATIVIDADES = ["remarcar", "trocar-tecnico"] as const;
export type AcaoLoteAtividades = (typeof ACOES_LOTE_ATIVIDADES)[number];

/** Uma página da lista tem 25; o máximo por vez cobre o dia de uma equipe inteira */
export const MAX_LOTE_ATIVIDADES = 50;

export const MSG_SEM_HORARIO = "Sem horário marcado: informe a hora.";
export const MSG_SEM_AGENDAMENTO = "Sem agendamento: informe o dia.";
/** Outra pessoa mudou a visita enquanto o lote rodava */
export const MSG_VISITA_MUDOU = "Visita alterada por outra pessoa. Atualize a lista e tente de novo.";
/** Agenda: dois despachantes. O cartão arrastado já estava noutro dia, hora ou equipe */
export const MSG_AGENDA_MUDOU = "Visita alterada por outra pessoa. A Agenda foi atualizada; mova de novo.";
export const MSG_NAO_E_DO_TECNICO = "A visita não é deste técnico.";
export const MSG_MESMO_TECNICO = "Escolha outro técnico para cobrir.";

export const ROTULO_ACAO_LOTE: Record<AcaoLoteAtividades, string> = {
  remarcar: "Remarcar",
  "trocar-tecnico": "Trocar técnico",
};

/** O tipo do modelo de e-mail (lib/email-templates) */
export const TEMPLATE_VISITA_REMARCADA = "VISITA_REMARCADA";
export const ACAO_HISTORICO_AVISO = "Cliente avisado da remarcação";
export const ACAO_HISTORICO_SEM_AVISO = "Cliente não avisado da remarcação";
export const ACAO_HISTORICO_TROCA = "Técnico trocado";

/** "terça-feira, 23/12/2026 às 14:00" (Brasília), a data do e-mail ao cliente */
export function textoDataVisita(quando: Date): string {
  const f = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const p = Object.fromEntries(f.formatToParts(quando).map((x) => [x.type, x.value]));
  return `${p.weekday}, ${p.day}/${p.month}/${p.year} às ${p.hour}:${p.minute}`;
}

/** O resumo do lote: "4 visitas remarcadas · 1 não pôde" */
export function resumoLote(acao: AcaoLoteAtividades, feitas: number, falhas: number): string {
  const verbo = acao === "remarcar" ? ["remarcada", "remarcadas"] : ["com técnico trocado", "com técnico trocado"];
  const partes = [`${feitas} ${feitas === 1 ? "visita" : "visitas"} ${feitas === 1 ? verbo[0] : verbo[1]}`];
  if (falhas) partes.push(`${falhas} ${falhas === 1 ? "não pôde" : "não puderam"}`);
  return partes.join(" · ");
}

/** O resumo dos avisos: "3 clientes avisados · 1 sem e-mail" */
export function resumoAvisos(avisados: number, semAviso: number): string {
  const partes = [`${avisados} ${avisados === 1 ? "cliente avisado" : "clientes avisados"}`];
  if (semAviso) partes.push(`${semAviso} sem aviso`);
  return partes.join(" · ");
}

/**
 * A visita que PASSOU DO HORÁRIO: agendada para hoje (Brasília), com hora marcada já passada e ainda sem início.
 * O "Atrasadas" do Painel olha o dia; esta olha a hora, para o despachante agir no mesmo dia (filtro
 * `passouHorario=1` da lista de Atividades).
 */
export function condPassouDoHorario(agora: Date): Prisma.AtividadeOsWhereInput {
  return {
    status: "AGENDADA",
    semHorario: false,
    dataAgendada: { gte: inicioHojeBR(agora), lt: agora },
  };
}

/** Uma equipe para a troca: todos os membros e os aptos (ativos e com competência no tipo da visita) */
export interface EquipeNaTroca { id: string; liderId: string | null; membros: string[]; aptos: string[] }

/**
 * AGENDA, VISÃO DIA: a visita vai da coluna de uma equipe para a de outra. Saem os membros da equipe `de` (menos quem também
 * é de outra equipe que fica na visita) e entram os aptos da `para`; quem foi acrescentado à mão fica. Da coluna "Sem equipe"
 * (`de` nulo) sai todo mundo: a equipe assume. O responsável passa a ser o líder da equipe nova ou o primeiro apto dela.
 */
export function trocaDeEquipe(
  atual: { tecnicoIds: string[]; equipeIds: string[] }, troca: { de: string | null; para: string }, equipes: EquipeNaTroca[],
): { tecnicoIds: string[]; responsavelId: string | null; equipeId: string; equipeIds: string[] } {
  const achar = (id: string) => equipes.find((e) => e.id === id);
  const ficam = atual.equipeIds.filter((id) => id !== troca.de && id !== troca.para);
  const presos = new Set(ficam.flatMap((id) => achar(id)?.membros ?? []));
  const saem = new Set(troca.de ? achar(troca.de)?.membros ?? [] : atual.tecnicoIds);
  const nova = achar(troca.para);
  const aptos = nova?.aptos ?? [];
  // Sem ninguém apto na equipe nova, a lista volta vazia: quem grava recusa com o motivo, em vez de deixar a visita sem dono
  const restantes = aptos.length ? atual.tecnicoIds.filter((t) => !saem.has(t) || presos.has(t)) : [];
  return {
    tecnicoIds: [...new Set([...aptos, ...restantes])],
    responsavelId: nova?.liderId && aptos.includes(nova.liderId) ? nova.liderId : aptos[0] ?? null,
    equipeId: troca.para, equipeIds: [troca.para, ...ficam],
  };
}
