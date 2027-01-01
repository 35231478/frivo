/**
 * Os lembretes de orçamento por e-mail (rotina diária, /api/email/processar-lembretes): qual lembrete sai hoje. Puro.
 * Os dias são os do calendário de Brasília: o orçamento que vence hoje ainda vale hoje.
 */
import { chaveDiaBR, diasAteDiaCivil } from "@/lib/fuso";

export interface ConfigLembretes {
  lembreteOrcNaoRespondido: boolean; lembreteOrcVencendo: boolean; lembreteOrcVencido: boolean;
  diasLembreteOrcamento: number; diasLembreteOrcamentoVencendo: number; maxLembretesOrcamento: number; pararSeVisualizado: boolean;
}
export interface OrcamentoDoLembrete { totalLembretes: number; lembretesAtivos: boolean; visualizadoEm: Date | null; lembreteEnviadoEm: Date | null }

/** O que a linha do tempo do orçamento diz de cada lembrete */
export const TEXTO_LEMBRETE = {
  nao_respondido: "Sem resposta", vencendo: "Perto da validade", vencido: "Validade encerrada", aprovado_sem_os: "Aprovado, falta agendar",
} as const;

/**
 * A validade renovada recomeça a contagem de lembretes: os que já saíram eram do prazo anterior. Vale para a data mais
 * adiante (ou sem data, que não vence mais); encurtar ou repetir a validade não muda nada.
 */
export function lembretesDaValidadeNova(antes: Date | null, depois: Date | null): { totalLembretes: 0; lembreteEnviadoEm: null } | null {
  const renovou = antes !== null && (depois === null || depois.getTime() > antes.getTime());
  return renovou ? { totalLembretes: 0, lembreteEnviadoEm: null } : null;
}

/** Dias do calendário de Brasília desde o instante */
export const diasDesde = (d: Date, agora: Date) => Math.round((Date.parse(chaveDiaBR(agora)) - Date.parse(chaveDiaBR(d))) / 86_400_000);

/**
 * No máximo um por dia e até o limite. "Parar se o cliente visualizou" vale para o orçamento sem resposta: o aprovado
 * foi visto, por definição, e o lembrete dele (falta agendar) nunca sairia.
 */
export function podeLembrar(cfg: Pick<ConfigLembretes, "maxLembretesOrcamento" | "pararSeVisualizado">, o: OrcamentoDoLembrete, agora: Date, aprovado = false): boolean {
  if (!o.lembretesAtivos || o.totalLembretes >= cfg.maxLembretesOrcamento) return false;
  if (!aprovado && cfg.pararSeVisualizado && o.visualizadoEm) return false;
  return !o.lembreteEnviadoEm || diasDesde(o.lembreteEnviadoEm, agora) >= 1;
}

/** Já se passaram os dias pedidos desde o último contato (o envio, a aprovação ou o lembrete anterior)? */
export const passouIntervalo = (dias: number, desde: Date, ultimoLembrete: Date | null | undefined, agora: Date) =>
  diasDesde(ultimoLembrete && ultimoLembrete > desde ? ultimoLembrete : desde, agora) >= dias;

/**
 * O lembrete de hoje do orçamento enviado. O mesmo assunto não se repete em dias seguidos:
 *  - "vencendo" e "vencido" saem uma vez por validade (o último lembrete já saiu dentro do prazo do aviso ou depois do
 *    vencimento); a validade nova recomeça;
 *  - "não respondido" sai a cada `diasLembreteOrcamento` dias, contados do envio ou do lembrete anterior.
 */
export function lembreteDoEnviado(cfg: ConfigLembretes, o: { validadeEm: Date | null; enviadoEm: Date | null; lembreteEnviadoEm?: Date | null }, agora: Date): "nao_respondido" | "vencendo" | "vencido" | null {
  const validade = diasAteDiaCivil(o.validadeEm, agora);
  // Quantos dias faltavam para a validade quando saiu o último lembrete
  const noUltimo = o.lembreteEnviadoEm ? diasAteDiaCivil(o.validadeEm, o.lembreteEnviadoEm) : null;
  if (validade !== null && validade < 0) return cfg.lembreteOrcVencido && !(noUltimo !== null && noUltimo < 0) ? "vencido" : null;
  if (cfg.lembreteOrcVencendo && validade !== null && validade <= cfg.diasLembreteOrcamentoVencendo) {
    return noUltimo !== null && noUltimo <= cfg.diasLembreteOrcamentoVencendo ? null : "vencendo";
  }
  if (cfg.lembreteOrcNaoRespondido && o.enviadoEm && passouIntervalo(cfg.diasLembreteOrcamento, o.enviadoEm, o.lembreteEnviadoEm, agora)) return "nao_respondido";
  return null;
}
