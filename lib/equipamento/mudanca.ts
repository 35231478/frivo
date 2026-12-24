/** Regras puras de onde o equipamento estava em cada data (o banco fica em local-na-data-server.ts) */
export interface MudancaDeLocal { em: Date; /** "Cliente · Local" de antes da mudança */ de: string | null }

/** O local de antes da primeira mudança depois da data; null = não mudou desde então */
export function localEm(mudancas: readonly MudancaDeLocal[], data: Date): string | null {
  return [...mudancas].sort((a, b) => a.em.getTime() - b.em.getTime()).find((m) => m.em.getTime() > data.getTime())?.de ?? null;
}

/** "Cliente · Local" → "Local" (o histórico grava os dois nomes) */
export function localDoTexto(s: string): string {
  const i = s.indexOf(" · ");
  return i < 0 ? s : s.slice(i + 3);
}
