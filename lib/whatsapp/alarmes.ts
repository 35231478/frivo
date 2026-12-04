/**
 * ATENDIMENTO WHATSAPP (PR 5) — os ALARMES e o período da RESPOSTA AUTOMÁTICA. Regras puras (sem banco).
 *
 * Os dois alarmes (ajuste do dono: contam SÓ dentro do horário comercial da empresa):
 *  - SEM RESPOSTA: o cliente escreveu por último e ninguém da empresa respondeu depois. Conta da última mensagem do
 *    cliente. A resposta automática não é resposta: o alarme continua até uma pessoa responder.
 *  - SEM OS: a conversa está aberta (o atendimento atual) e nenhuma OS nem orçamento foi ligado a ela. Conta da abertura
 *    do atendimento. Encerrar a conversa (engano, dúvida resolvida) também tira o alarme.
 *
 * Mensagem fora do expediente começa a contar na abertura do expediente seguinte: com a jornada padrão e 30 minutos,
 * a mensagem de sexta às 20h vira alarme segunda às 8h30.
 */
import { inicioDoExpediente, JORNADA_PADRAO, somarMinutosUteis, type Jornada } from "@/lib/atendimento/prazo";
import type { PreferenciasAtendimento } from "./preferencias";

export type TipoAlarme = "SEM_RESPOSTA" | "SEM_OS";

export interface ConversaParaAlarme {
  situacao: string;
  ultimaEntradaEm: Date | null;
  /** A última resposta de uma PESSOA da empresa (a automática não conta) */
  ultimaSaidaEm: Date | null;
  abertaEm: Date;
  /** Já tem OS ou orçamento ligado neste atendimento */
  temOs: boolean;
}

export interface Alarme {
  tipo: TipoAlarme;
  /** De quando conta (a mensagem do cliente ou a abertura do atendimento) */
  desde: Date;
  /** Quando virou alarme (desde + os minutos, só no horário comercial) */
  limite: Date;
}

const jornadaValida = (j: Jornada) => (j.some((e) => !!e && e.fim > e.inicio) ? j : JORNADA_PADRAO);

/** Quando `desde` + `minutos` de horário comercial vence */
export const limiteDoAlarme = (desde: Date, minutos: number, jornada: Jornada) => somarMinutosUteis(desde, minutos, jornadaValida(jornada));

/** O cliente escreveu por último? (esperando a resposta de uma pessoa) */
export const esperandoResposta = (c: Pick<ConversaParaAlarme, "ultimaEntradaEm" | "ultimaSaidaEm">) =>
  !!c.ultimaEntradaEm && (!c.ultimaSaidaEm || c.ultimaEntradaEm.getTime() > c.ultimaSaidaEm.getTime());

/** Os alarmes da conversa AGORA (nenhum, um ou os dois) */
export function alarmesDaConversa(c: ConversaParaAlarme, a: PreferenciasAtendimento["alarmes"], jornada: Jornada, agora: Date): Alarme[] {
  if (c.situacao !== "ABERTA") return [];
  const out: Alarme[] = [];
  if (a.semRespostaMin != null && esperandoResposta(c)) {
    const limite = limiteDoAlarme(c.ultimaEntradaEm!, a.semRespostaMin, jornada);
    if (limite.getTime() <= agora.getTime()) out.push({ tipo: "SEM_RESPOSTA", desde: c.ultimaEntradaEm!, limite });
  }
  if (a.semOsMin != null && !c.temOs) {
    const limite = limiteDoAlarme(c.abertaEm, a.semOsMin, jornada);
    if (limite.getTime() <= agora.getTime()) out.push({ tipo: "SEM_OS", desde: c.abertaEm, limite });
  }
  return out;
}

/**
 * O corte grosso para o banco: o alarme só pode existir se `desde` for anterior a agora − minutos (o relógio corre
 * pelo menos tão rápido quanto o horário comercial). O resto é decidido por alarmesDaConversa.
 */
export const desdeNoMaximo = (minutos: number, agora: Date) => new Date(agora.getTime() - minutos * 60_000);

export const ROTULO_ALARME: Record<TipoAlarme, string> = { SEM_RESPOSTA: "Sem resposta", SEM_OS: "Sem OS" };

/** "Sem resposta desde 14:05" · "Sem OS desde ontem" (a hora curta da lista) */
export function textoDoAlarme(a: Pick<Alarme, "tipo" | "desde">, horaCurta: (d: Date) => string): string {
  return `${ROTULO_ALARME[a.tipo]} desde ${horaCurta(a.desde)}`;
}

/* ───────── resposta automática fora do expediente ───────── */

/** Está fora do expediente da empresa? (dentro = o início do expediente é o próprio instante) */
export const foraDoExpediente = (d: Date, jornada: Jornada) => inicioDoExpediente(d, jornadaValida(jornada)).getTime() !== d.getTime();

/** O PERÍODO fora do expediente é identificado pela abertura seguinte (sexta 18h → segunda 8h é um período só) */
export const periodoFora = (d: Date, jornada: Jornada) => inicioDoExpediente(d, jornadaValida(jornada)).getTime();

/**
 * Manda a resposta automática para esta mensagem? Ligada, mensagem fora do expediente, e:
 *  - ainda não respondida automaticamente NESTE período (uma vez por conversa por período: a 2ª mensagem da mesma
 *    noite não recebe outra);
 *  - ninguém da equipe respondeu a conversa neste período (quem está de plantão já está conversando: a automática
 *    no meio da conversa só atrapalharia).
 */
export function deveResponderAutomatico(o: {
  ativa: boolean;
  recebidaEm: Date;
  /** A última resposta automática desta conversa (null = nunca) */
  ultimaAutomaticaEm: Date | null;
  /** A última resposta de uma PESSOA da empresa (null = nunca) */
  ultimaRespostaEm?: Date | null;
  jornada: Jornada;
}): boolean {
  if (!o.ativa || !foraDoExpediente(o.recebidaEm, o.jornada)) return false;
  const periodo = periodoFora(o.recebidaEm, o.jornada);
  const nestePeriodo = (d: Date | null | undefined) => !!d && foraDoExpediente(d, o.jornada) && periodoFora(d, o.jornada) === periodo;
  return !nestePeriodo(o.ultimaAutomaticaEm) && !nestePeriodo(o.ultimaRespostaEm);
}
