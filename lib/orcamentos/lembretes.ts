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

export function lembreteDoEnviado(cfg: ConfigLembretes, o: { validadeEm: Date | null; enviadoEm: Date | null }, agora: Date): "nao_respondido" | "vencendo" | "vencido" | null {
  const validade = diasAteDiaCivil(o.validadeEm, agora);
  if (validade !== null && validade < 0) return cfg.lembreteOrcVencido ? "vencido" : null;
  if (cfg.lembreteOrcVencendo && validade !== null && validade <= cfg.diasLembreteOrcamentoVencendo) return "vencendo";
  if (cfg.lembreteOrcNaoRespondido && o.enviadoEm && diasDesde(o.enviadoEm, agora) >= cfg.diasLembreteOrcamento) return "nao_respondido";
  return null;
}
