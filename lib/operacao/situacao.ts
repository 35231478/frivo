/**
 * A SITUAÇÃO da atividade na Linha do tempo e no Mapa (padrão Field Control) — regra pura, sem banco e sem React.
 *
 * Oito situações, a mesma cor nas duas telas (a barra da linha do tempo e o pino do mapa leem daqui):
 *
 *   Pendente         ainda sem quem execute (nem responsável nem equipe)
 *   Agendada         com quem execute e dia marcado, ainda não começou
 *   Em deslocamento  o técnico tocou "A caminho" hoje e ainda não chegou (derivado, lib/os/estado-atividade)
 *   Em andamento     começou e não terminou
 *   Pausada          em andamento com uma pausa comum aberta (almoço, outro serviço)
 *   Impedida         em andamento com uma pausa de IMPEDIMENTO aberta
 *   Concluída
 *   Cancelada
 *
 * As cores são dos tokens da identidade (lib/ui/tokens.ts): nenhuma cor nova. A pendente é a única clara (contorno
 * pontilhado no tom da marca), porque ainda não é compromisso de ninguém.
 */
import { acento, corDado, status } from "@/lib/ui/tokens";
import { estadoVisivelDaAtividade, type AvisoDaAtividade } from "@/lib/os/estado-atividade";

export const SITUACOES = ["PENDENTE", "AGENDADA", "EM_DESLOCAMENTO", "EM_ANDAMENTO", "PAUSADA", "IMPEDIDA", "CONCLUIDA", "CANCELADA"] as const;
export type Situacao = (typeof SITUACOES)[number];

export const ROTULO_SITUACAO: Record<Situacao, string> = {
  PENDENTE: "Pendente",
  AGENDADA: "Agendada",
  EM_DESLOCAMENTO: "Em deslocamento",
  EM_ANDAMENTO: "Em andamento",
  PAUSADA: "Pausada",
  IMPEDIDA: "Impedida",
  CONCLUIDA: "Concluída",
  CANCELADA: "Cancelada",
};

/**
 * A cor de cada situação: `fundo` (a barra e o pino), `texto` (a letra sobre o fundo) e `borda`. Branco sobre
 * cada fundo escuro passa 4.5:1; a pendente usa o texto escuro da marca sobre o claro.
 */
export const COR_SITUACAO: Record<Situacao, { fundo: string; texto: string; borda: string }> = {
  PENDENTE: { fundo: acento.claro, texto: acento.hover, borda: acento.DEFAULT },
  AGENDADA: { fundo: acento.DEFAULT, texto: "#FFFFFF", borda: acento.DEFAULT },
  EM_DESLOCAMENTO: { fundo: status.deslocamento.DEFAULT, texto: "#FFFFFF", borda: status.deslocamento.DEFAULT },
  EM_ANDAMENTO: { fundo: status.atencao.DEFAULT, texto: "#FFFFFF", borda: status.atencao.DEFAULT },
  PAUSADA: { fundo: corDado.fucsia, texto: "#FFFFFF", borda: corDado.fucsia },
  IMPEDIDA: { fundo: corDado.rosa, texto: "#FFFFFF", borda: corDado.rosa },
  CONCLUIDA: { fundo: status.ok.DEFAULT, texto: "#FFFFFF", borda: status.ok.DEFAULT },
  CANCELADA: { fundo: status.previsto.DEFAULT, texto: "#FFFFFF", borda: status.previsto.DEFAULT },
};

/** O estilo inline de uma barra/pino na cor da situação (a pendente com contorno pontilhado) */
export function estiloSituacao(s: Situacao): { background: string; color: string; border: string } {
  const c = COR_SITUACAO[s];
  return { background: c.fundo, color: c.texto, border: `1px ${s === "PENDENTE" ? "dashed" : "solid"} ${c.borda}` };
}

export interface AtividadeParaSituacao {
  status: string;
  /** Tem responsável ou alguém na equipe da atividade */
  temExecutor: boolean;
  avisosCliente?: AvisoDaAtividade[] | null;
  /** As pausas ABERTAS da atividade (fim nulo) */
  pausasAbertas?: { impedimento: boolean }[] | null;
}

/** A situação da atividade agora (o "Em deslocamento" é só o de hoje, como no calendário) */
export function situacaoDaAtividade(a: AtividadeParaSituacao, agora: Date = new Date()): Situacao {
  if (a.status === "CANCELADA") return "CANCELADA";
  if (a.status === "CONCLUIDA") return "CONCLUIDA";
  if (a.status === "EM_ANDAMENTO") {
    const pausas = a.pausasAbertas ?? [];
    return pausas.some((p) => p.impedimento) ? "IMPEDIDA" : pausas.length ? "PAUSADA" : "EM_ANDAMENTO";
  }
  if (!a.temExecutor) return "PENDENTE";
  return estadoVisivelDaAtividade(a, agora) === "EM_DESLOCAMENTO" ? "EM_DESLOCAMENTO" : "AGENDADA";
}
