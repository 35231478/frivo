/**
 * A falta das fotos mínimas é perguntada UMA vez por equipamento. Quem já respondeu no Próximo ("Seguir sem foto") não
 * responde de novo no fim: o Concluir mostra só a linha "Sem as fotos mínimas", com "Ver". Quem não pode concluir sem
 * elas continua parando no fim: ali é a trava, não a pergunta (lib/tecnico/faltam-ao-concluir).
 * Conveniência do aparelho, por atividade, até concluir (sem armazenamento, a pergunta volta a aparecer).
 */
const CHAVE = "frivo:sem-foto-respondido:";

/** Os equipamentos da atividade em que já se escolheu seguir sem foto */
export function semFotoRespondidos(atividadeId: string): ReadonlySet<string> {
  try {
    const lidos: unknown = JSON.parse(globalThis.localStorage?.getItem(CHAVE + atividadeId) ?? "[]");
    return new Set(Array.isArray(lidos) ? lidos.filter((id): id is string => typeof id === "string") : []);
  } catch { return new Set(); }
}

export function responderSemFoto(atividadeId: string, equipamentoIds: readonly string[]): ReadonlySet<string> {
  const ids = new Set([...semFotoRespondidos(atividadeId), ...equipamentoIds]);
  try { globalThis.localStorage?.setItem(CHAVE + atividadeId, JSON.stringify([...ids])); } catch { /* sem armazenamento */ }
  return ids;
}

/** Concluída: se a OS for reaberta, a pergunta volta */
export function esquecerSemFoto(atividadeId: string): void {
  try { globalThis.localStorage?.removeItem(CHAVE + atividadeId); } catch { /* sem armazenamento */ }
}
