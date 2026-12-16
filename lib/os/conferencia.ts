/**
 * FICHA DA OS, parte 5 — a etapa A CONFERIR antes de faturar (proposta, seção 3.9). Regras puras.
 *
 * Concluída a OS, ela passa pela conferência de quem tem a permissão "Conferir materiais do campo" antes de ser
 * faturada. A fila e a aprovação são as do A17 (lib/materiais/conferencia-server): esta parte amplia quem entra
 * e faz o Faturar esperar. Tudo configurável (Configurações › Materiais do campo):
 *  - a etapa liga e desliga com a chave de sempre ("Conferir materiais das OS concluídas", padrão ligada);
 *  - quais OS entram: TODAS as concluídas com algo a cobrar, mais as com destaque (padrão), ou só as com DESTAQUE;
 *  - Faturar espera a conferência (padrão sim) ou fatura e confere depois.
 */
import type { EstagioOs } from "@/lib/os/status";

export type QuaisConferir = "TODAS" | "DESTAQUE";
export const QUAIS_CONFERIR: readonly QuaisConferir[] = ["TODAS", "DESTAQUE"];
export const ROTULO_QUAIS_CONFERIR: Record<QuaisConferir, string> = {
  TODAS: "Todas as concluídas com algo a cobrar",
  DESTAQUE: "Só as com destaque (material fora do previsto, sem material, estoque negativo)",
};
export const ehQuaisConferir = (v: unknown): v is QuaisConferir => v === "TODAS" || v === "DESTAQUE";

export interface EtapaConferir {
  /** A chave "Conferir materiais das OS concluídas" */
  ligada: boolean;
  quais: QuaisConferir;
  /** Faturar e Gerar medição esperam a conferência */
  faturarEspera: boolean;
}
/** Os padrões de fábrica (os mesmos do banco) */
export const ETAPA_CONFERIR_PADRAO: EtapaConferir = { ligada: true, quais: "TODAS", faturarEspera: true };

/** A configuração da empresa (linha de configuracoes, ou nada) como a etapa a entende. Sem o módulo Financeiro não há
 *  o que cobrar: só as OS com destaque entram, e não há Faturar para esperar. */
export function etapaDaEmpresa(
  c: { conferirMateriais?: boolean | null; conferenciaQuais?: string | null; faturarEsperaConferencia?: boolean | null } | null | undefined,
  temFinanceiro = true,
): EtapaConferir {
  const quais = ehQuaisConferir(c?.conferenciaQuais) ? c!.conferenciaQuais as QuaisConferir : ETAPA_CONFERIR_PADRAO.quais;
  return {
    ligada: c?.conferirMateriais ?? ETAPA_CONFERIR_PADRAO.ligada,
    quais: temFinanceiro ? quais : "DESTAQUE",
    faturarEspera: temFinanceiro && (c?.faturarEsperaConferencia ?? ETAPA_CONFERIR_PADRAO.faturarEspera),
  };
}

/**
 * ALGO A COBRAR (o critério do modo TODAS): itens na OS, material lançado em campo (não removido) ou adicional que
 * ficou para cobrar. O filtro do banco da fila é o espelho disto (lib/materiais/conferencia-server, `ondeDaFila`).
 */
export function temAlgoACobrar(c: { itens: number; materiais: number; adicionaisACobrar: number }): boolean {
  return c.itens > 0 || c.materiais > 0 || c.adicionaisACobrar > 0;
}

/** No modo TODAS, a OS concluída com algo a cobrar entra quando foi concluída a partir de `desde` (a fila não nasce
 *  cheia com as OS antigas). Sem a data de conclusão, não entra por este caminho (o destaque continua valendo). */
export function entraPorCobrar(
  os: { concluidaEm: Date | string | null | undefined; temACobrar: boolean },
  etapa: Pick<EtapaConferir, "quais">, desde: Date | string,
): boolean {
  if (etapa.quais !== "TODAS" || !os.temACobrar || !os.concluidaEm) return false;
  return new Date(os.concluidaEm).getTime() >= new Date(desde).getTime();
}

/** Onde a OS está na etapa. A situação vem do servidor (a fila do A17: pendente, conferida, ou fora dela) */
export type SituacaoConferir = "NAO_SE_APLICA" | "A_CONFERIR" | "CONFERIDA";
export function situacaoConferir(daFila: "pendente" | "conferida" | null | undefined): SituacaoConferir {
  return daFila === "pendente" ? "A_CONFERIR" : daFila === "conferida" ? "CONFERIDA" : "NAO_SE_APLICA";
}

/**
 * O portão de Faturar e Gerar medição: com a etapa ligada e "Faturar espera" ligado, a OS a conferir não fatura.
 * Só vale para a OS concluída a partir de `desde` (a hora em que a etapa passou a valer na empresa): a OS antiga que
 * já estava na fila do A17 sem conferir continua na fila, mas fatura como antes — o deploy não trava o que já existia.
 */
export function faturarEsperaConferencia(
  etapa: EtapaConferir, situacao: SituacaoConferir, concluidaEm: Date | string | null | undefined, desde: Date | string,
): boolean {
  if (!etapa.ligada || !etapa.faturarEspera || situacao !== "A_CONFERIR" || !concluidaEm) return false;
  return new Date(concluidaEm).getTime() >= new Date(desde).getTime();
}
export const MSG_FATURAR_ESPERA_CONFERENCIA =
  "Falta conferir a OS: quem tem a permissão Conferir materiais confere o material e os valores antes de faturar.";

/**
 * Com quem a próxima ação está, para quem não pode fazê-la (proposta 3.9: um selo, não um botão que o servidor vai
 * recusar). Uma pessoa: o nome dela; mais de uma: "o administrativo"; ninguém com a permissão: diz o que falta.
 */
export function comQuemEsta(nomes: readonly string[], para: "conferir" | "faturar"): string {
  const unicos = [...new Set(nomes.map((n) => n.trim()).filter(Boolean))];
  if (unicos.length === 1) return `Com ${unicos[0]} para ${para}`;
  if (unicos.length > 1) return `Com o administrativo para ${para}`;
  return para === "conferir" ? "Ninguém tem a permissão Conferir materiais" : "Ninguém tem a permissão de faturar";
}

/* ───────── A trilha com o passo Conferida ───────── */

export type EtapaTrilha = Exclude<EstagioOs, "CANCELADA"> | "CONFERIDA";
export const ROTULO_ETAPA_TRILHA: Record<EtapaTrilha, string> = {
  ABERTA: "Aberta", AGENDADA: "Agendada", EM_ANDAMENTO: "Em execução", CONCLUIDA: "Concluída", CONFERIDA: "Conferida", FATURADA: "Faturada",
};
export type EstadoPasso = "feito" | "atual" | "futuro";

/**
 * Os passos da trilha. O passo Conferida aparece com a etapa ligada, enquanto a OS não terminou (ainda não se sabe se
 * vai passar pela conferência) e, terminada, só se ela passou ou está passando (a OS sem nada a cobrar não ganha um
 * passo que nunca acontece). Concluída e conferida: o atual é Conferida. Faturada: todos feitos.
 */
export function passosDaTrilha(estagio: EstagioOs, etapaLigada: boolean, situacao: SituacaoConferir): { etapa: EtapaTrilha; estado: EstadoPasso }[] | null {
  if (estagio === "CANCELADA") return null;
  const terminou = estagio === "CONCLUIDA" || estagio === "FATURADA";
  const comConferida = etapaLigada && (!terminou || situacao !== "NAO_SE_APLICA");
  const etapas: EtapaTrilha[] = ["ABERTA", "AGENDADA", "EM_ANDAMENTO", "CONCLUIDA", ...(comConferida ? ["CONFERIDA" as const] : []), "FATURADA"];
  const atualEtapa: EtapaTrilha = estagio === "CONCLUIDA" && comConferida && situacao === "CONFERIDA" ? "CONFERIDA" : estagio;
  const atual = etapas.indexOf(atualEtapa);
  return etapas.map((etapa, i) => ({ etapa, estado: estagio === "FATURADA" || i < atual ? "feito" : i === atual ? "atual" : "futuro" }));
}
