/** "45 min", "1 h 20 min" */
export const textoDuracao = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`);

/** Quanto tempo passou da hora marcada sem a visita começar: "Não iniciada há 40 min"; de outro dia, em dias (null = ainda não passou) */
export function textoNaoIniciada(marcada: Date | string, agora: Date | string): string | null {
  const min = Math.floor((new Date(agora).getTime() - new Date(marcada).getTime()) / 60_000);
  if (min < 1) return null;
  const dias = Math.floor(min / 1440);
  return `Não iniciada há ${dias ? `${dias} ${dias === 1 ? "dia" : "dias"}` : textoDuracao(min)}`;
}
