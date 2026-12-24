/**
 * A visita que o "Acompanhar" abre no celular: a que está em andamento agora. Com mais de uma, a que começou por último
 * (a de hoje, não a esquecida aberta de ontem). Sem nenhuma, null: a tela vai para a lista de atividades.
 */
export function visitaEmCurso<T extends { id: string; status: string; iniciadaEm?: string | Date | null; arquivadaEm?: string | Date | null }>(atividades: readonly T[]): T | null {
  const quando = (a: T) => (a.iniciadaEm ? new Date(a.iniciadaEm).getTime() : 0);
  return atividades.filter((a) => a.status === "EM_ANDAMENTO" && !a.arquivadaEm).sort((a, b) => quando(b) - quando(a))[0] ?? null;
}

/** Abaixo de lg o menu é a barra de baixo e a OS fica numa coluna (o mesmo corte do Tailwind) */
export const telaDeCelular = () => typeof window !== "undefined" && !!window.matchMedia?.("(max-width: 1023px)").matches;
