/**
 * Os itens das Pendências que são ATIVIDADES (visitas): o toque abre a lista de Atividades só com elas, o mesmo número do
 * painel. A regra de cada uma vem de quem conta (lib/execucao/andamento-server, lib/pausas/servidor e lib/equipes/visitas-da-equipe-inativa); aqui, os nomes.
 */
export const ROTULO_PENDENCIA_ATIVIDADE = {
  esquecidas: "Esquecidas em andamento",
  impedimento: "Pausadas por impedimento",
  nao_concluida: "Não concluídas, a reagendar",
  equipe_inativa: "Atrasadas de equipe inativa",
} as const;
export type PendenciaAtividade = keyof typeof ROTULO_PENDENCIA_ATIVIDADE;

export const ehPendenciaAtividade = (v: unknown): v is PendenciaAtividade => typeof v === "string" && Object.prototype.hasOwnProperty.call(ROTULO_PENDENCIA_ATIVIDADE, v);

/** A lista só com as da pendência (`arquivadas=1`: a visita arquivada também conta no número) */
export const urlPendenciaAtividade = (p: PendenciaAtividade) => `/atividades?pendencia=${p}&arquivadas=1`;
