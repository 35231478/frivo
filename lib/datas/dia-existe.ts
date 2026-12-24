/**
 * Caçada FI2-3: "AAAA-MM-DD" de um dia que existe no calendário. `new Date("2026-02-30T00:00:00Z")` vira 02/03 calado e
 * "2026-12-32" vira Invalid Date (erro 500 no Prisma). Sem dependências: entra em schemas usados também na tela.
 */
export function diaIsoExiste(v: unknown): boolean {
  if (typeof v !== "string") return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return false;
  const [a, mes, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (a < 1900 || a > 2199) return false; // "0206" é erro de digitação
  const dt = new Date(Date.UTC(a, mes - 1, d));
  return dt.getUTCFullYear() === a && dt.getUTCMonth() === mes - 1 && dt.getUTCDate() === d;
}
