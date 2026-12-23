/**
 * Quem respondeu PRIMEIRO um item do checklist. A linha guarda só quem gravou por último (respondidoPorId): quando
 * outra pessoa corrige, o autor anterior passa para `primeiroPorId`, uma vez só. A resposta antiga também fica
 * protegida (nada a preencher no banco): o autor dela é lido na hora da correção.
 */
export function guardaPrimeiro(atual: { respondidoPorId: string | null; primeiroPorId: string | null } | null | undefined, usuarioId: string | null | undefined): { primeiroPorId?: string } {
  if (!atual?.respondidoPorId || atual.primeiroPorId || atual.respondidoPorId === usuarioId) return {};
  return { primeiroPorId: atual.respondidoPorId };
}
