/**
 * CONFIRMAÇÃO DA VISITA: o escritório pede ao cliente que confirme a visita marcada, e a resposta fica guardada. Puro
 * (tela, rotas, link público, app e testes); o banco está em lib/visitas/confirmacao-server.
 *
 *  - O pedido é de um dia e de uma hora. Remarcou ou trocou o horário: ele deixa de valer, sem ninguém precisar avisar.
 *  - O link vale até a hora da visita; a visita sem hora marcada, até o fim do dia.
 *  - "Pedir outro dia" não mexe na agenda: o escritório remarca, com os dias indicados já preenchidos.
 *  - Nada sai sozinho: o e-mail e o WhatsApp só com o toque de uma pessoa.
 */
import { chaveDiaBR, horaBR, inicioHojeBR, partesBR } from "@/lib/fuso";
import { textoDosDias } from "@/lib/orcamentos/dias-do-cliente";
import { textoDataVisita } from "@/lib/despacho/regras";

export const SITUACOES_CONFIRMACAO = ["A_PEDIR", "ENVIADO", "CONFIRMADA", "OUTRO_DIA"] as const;
export type SituacaoConfirmacao = (typeof SITUACOES_CONFIRMACAO)[number];
export const ROTULO_CONFIRMACAO: Record<SituacaoConfirmacao, string> = {
  A_PEDIR: "A pedir", ENVIADO: "Pedido enviado", CONFIRMADA: "Confirmada", OUTRO_DIA: "Pediu outro dia",
};
export const ehSituacaoConfirmacao = (v: unknown): v is SituacaoConfirmacao => (SITUACOES_CONFIRMACAO as readonly unknown[]).includes(v);

export const RESPOSTAS = ["CONFIRMADA", "OUTRO_DIA"] as const;
export type RespostaVisita = (typeof RESPOSTAS)[number];
export type CanalConfirmacao = "EMAIL" | "WHATSAPP";

/** O modelo do e-mail (Configurações › E-mail › Modelos) */
export const TEMPLATE_CONFIRMAR_VISITA = "VISITA_CONFIRMAR";
/** Como o escritório lê no Histórico da OS */
export const ACAO_PEDIDO = "Confirmação da visita pedida";
export const ACAO_PEDIDO_FALHOU = "Confirmação da visita não enviada";
export const ACAO_RESPOSTA: Record<RespostaVisita, string> = { CONFIRMADA: "Visita confirmada pelo cliente", OUTRO_DIA: "Cliente pediu outro dia" };

/** Como o técnico lê no cartão do app */
export const ROTULO_NO_APP: Record<RespostaVisita, string> = { CONFIRMADA: "Visita confirmada", OUTRO_DIA: "Cliente pediu outro dia" };

export const MSG_JA_PEDIDA = "O pedido desta visita já foi enviado.";
export const MSG_JA_RESPONDIDA = "O cliente já respondeu. Atualize a página.";
export const MSG_ACABOU_DE_SAIR = "O pedido saiu há menos de um minuto. Aguarde para enviar de novo.";
export const MSG_NAO_CABE = "Só a visita marcada e ainda não iniciada recebe o pedido.";
export const MSG_SEM_CELULAR = "Cliente sem celular. Preencha o celular no cadastro.";
/** Entre um envio e o "Enviar de novo" */
export const ESPERA_REENVIO_MS = 60_000;

export interface VisitaAConfirmar { status: string; dataAgendada: Date | null; semHorario: boolean; osStatus: string }
export interface PedidoGravado {
  dataAgendada: Date; semHorario: boolean; enviadaEm: Date | null; resposta: string | null; respondidaEm: Date | null; encerradaEm: Date | null;
}

/** A visita ainda recebe resposta: marcada, não iniciada, de OS aberta e com a hora (ou, sem hora, o dia) por chegar */
export function aceitaResposta(v: VisitaAConfirmar, agora: Date = new Date()): boolean {
  if (v.status !== "AGENDADA" || !v.dataAgendada || ["CANCELADA", "CONCLUIDA"].includes(v.osStatus)) return false;
  return v.semHorario ? v.dataAgendada >= inicioHojeBR(agora) : v.dataAgendada > agora;
}

/** O pedido é deste dia e desta hora: o da data antiga não vale para a nova */
export const valeParaAVisita = (p: Pick<PedidoGravado, "dataAgendada" | "semHorario" | "encerradaEm">, v: Pick<VisitaAConfirmar, "dataAgendada" | "semHorario">) =>
  !p.encerradaEm && p.dataAgendada.getTime() === v.dataAgendada?.getTime() && p.semHorario === v.semHorario;

/** O pedido que vale entre os gravados da visita */
export const pedidoQueVale = <P extends Pick<PedidoGravado, "dataAgendada" | "semHorario" | "encerradaEm">>(pedidos: readonly P[], v: Pick<VisitaAConfirmar, "dataAgendada" | "semHorario">): P | null =>
  pedidos.find((p) => valeParaAVisita(p, v)) ?? null;

/** A situação na lista, de hoje em diante. null: cancelada, de dia passado ou que já não recebe o pedido */
export function situacaoDaConfirmacao(v: VisitaAConfirmar, pedidos: readonly PedidoGravado[], agora: Date = new Date()): SituacaoConfirmacao | null {
  if (!v.dataAgendada || v.dataAgendada < inicioHojeBR(agora) || v.status === "CANCELADA" || v.osStatus === "CANCELADA") return null;
  const p = pedidoQueVale(pedidos, v);
  if (p?.resposta) return p.resposta as RespostaVisita;
  if (!aceitaResposta(v, agora)) return null;
  return p?.enviadaEm ? "ENVIADO" : "A_PEDIR";
}

/* ───────── o link público ───────── */

export type EstadoDoLink = "ABERTO" | RespostaVisita | "MUDOU" | "CANCELADA" | "ENCERRADA" | "VENCIDO";

/** O que o link mostra agora. A visita cancelada ou remarcada vem antes de tudo, mesmo já respondida */
export function estadoDoLink(p: PedidoGravado, v: VisitaAConfirmar, agora: Date = new Date()): EstadoDoLink {
  if (v.status === "CANCELADA" || v.osStatus === "CANCELADA") return "CANCELADA";
  if (!valeParaAVisita(p, v)) return "MUDOU";
  // Passou o dia da visita: nem a resposta já dada fica aberta no link
  if (p.dataAgendada < inicioHojeBR(agora)) return "VENCIDO";
  if (p.resposta) return p.resposta as RespostaVisita;
  if (v.status !== "AGENDADA" || v.osStatus === "CONCLUIDA") return "ENCERRADA";
  return aceitaResposta(v, agora) ? "ABERTO" : "VENCIDO";
}

/** O link que não recebe resposta: o que houve e com quem falar */
export function textoDoEstado(estado: Exclude<EstadoDoLink, "ABERTO" | RespostaVisita>, empresa?: string | null): { titulo: string; texto: string } {
  const quem = empresa || "a empresa";
  if (estado === "CANCELADA") return { titulo: "Visita cancelada", texto: `Esta visita foi cancelada. Para marcar outra, fale com ${quem}.` };
  if (estado === "MUDOU") return { titulo: "Visita remarcada", texto: `O dia ou o horário mudou, e este link não vale mais. Para saber a nova data, fale com ${quem}.` };
  if (estado === "ENCERRADA") return { titulo: "Visita em atendimento ou concluída", texto: `Esta visita não recebe mais resposta. Em caso de dúvida, fale com ${quem}.` };
  return { titulo: "Prazo encerrado", texto: `A hora desta visita já passou. Para falar sobre ela, entre em contato com ${quem}.` };
}

/** "terça-feira, 05/01/2027" */
export const diaPorExtenso = (d: Date) => textoDataVisita(d).replace(/ às .*$/, "");
/** "terça-feira, 05/01/2027 às 14:00"; sem hora marcada, só o dia */
export const quandoPorExtenso = (d: Date, semHorario: boolean) => (semHorario ? diaPorExtenso(d) : textoDataVisita(d));
/** "Manhã, às 09:00" ou "Sem hora marcada" */
export function periodoDaVisita(d: Date, semHorario: boolean): string {
  if (semHorario) return "Sem hora marcada";
  const { hora } = partesBR(d);
  return `${hora < 12 ? "Manhã" : hora < 18 ? "Tarde" : "Noite"}, às ${horaBR(d)}`;
}

export const caminhoDaConfirmacao = (token: string) => `/visita/${token}`;

/** A mensagem pronta do WhatsApp */
export function mensagemDoPedido(p: { empresa: string; quando: string; local?: string | null; link: string }): string {
  return `${p.empresa}: visita marcada para ${p.quando}${p.local ? `, em ${p.local}` : ""}. Para confirmar ou pedir outro dia, acesse: ${p.link}`;
}

/* ───────── a resposta na tela ───────── */

/** O que a lista, a OS e o app recebem da confirmação */
export interface ConfirmacaoNaTela {
  situacao: SituacaoConfirmacao;
  canal?: string | null; enviadaEm?: string | null; enviadaPara?: string | null;
  respondidaEm?: string | null; origem?: string | null;
  dias?: string[]; periodo?: string | null;
}

type PedidoDaTela = PedidoGravado & { canal?: string | null; enviadaPara?: string | null; origem?: string | null; diasIndicados?: string[]; periodoIndicado?: string | null };

const daTela = (situacao: SituacaoConfirmacao, p: PedidoDaTela | null): ConfirmacaoNaTela => ({
  situacao,
  ...(p?.enviadaEm && { canal: p.canal, enviadaEm: p.enviadaEm.toISOString(), enviadaPara: p.enviadaPara }),
  ...(p?.resposta && { respondidaEm: p.respondidaEm?.toISOString() ?? null, origem: p.origem, dias: p.diasIndicados ?? [], periodo: p.periodoIndicado ?? null }),
});

/** A confirmação da linha da lista */
export function confirmacaoDaLinha(v: VisitaAConfirmar, pedidos: readonly PedidoDaTela[], agora: Date = new Date()): ConfirmacaoNaTela | null {
  const situacao = situacaoDaConfirmacao(v, pedidos, agora);
  return situacao && daTela(situacao, pedidoQueVale(pedidos, v));
}

/** A resposta do cliente para a visita como está marcada: fica à vista na OS também depois do dia */
export function respostaDaVisita(v: Pick<VisitaAConfirmar, "dataAgendada" | "semHorario">, pedidos: readonly PedidoDaTela[] = []): ConfirmacaoNaTela | null {
  const p = pedidoQueVale(pedidos, v);
  return p?.resposta ? daTela(p.resposta as RespostaVisita, p) : null;
}

/** "Dias indicados: 12/01 (ter), pela manhã" */
export const textoDosIndicados = (c: Pick<ConfirmacaoNaTela, "dias" | "periodo"> | null | undefined) =>
  textoDosDias({ diasIndicados: c?.dias, periodoIndicado: c?.periodo });

/** Os dias indicados que ainda servem para remarcar, do primeiro para o último */
export const diasParaRemarcar = (c: Pick<ConfirmacaoNaTela, "situacao" | "dias"> | null | undefined, agora: Date = new Date()): string[] =>
  c?.situacao === "OUTRO_DIA" ? (c.dias ?? []).filter((d) => d >= chaveDiaBR(agora)) : [];
