// ROBÔ — UM DIA INTEIRO: o relógio do dia, um só para o servidor e para os celulares.
// O arquivo guarda o deslocamento em segundos ("+24500"): o servidor sobe com o libfaketime lendo esse arquivo (vale
// também para o relógio do Prisma) e cada celular recebe o mesmo deslocamento no `Date` da página.
import fs from "node:fs";

export const ARQUIVO = process.env.ROBO_DIA_RELOGIO ?? "/tmp/robo-dia-relogio";
let atual = 0;

/** O deslocamento de agora, em milissegundos */
export const deslocamento = () => atual;
export const agoraDoDia = () => new Date(Date.now() + atual);

/** Põe o relógio do dia no instante pedido. */
export function acertar(instante) {
  atual = Math.round((instante.getTime() - Date.now()) / 1000) * 1000;
  fs.writeFileSync(ARQUIVO, `${atual >= 0 ? "+" : ""}${atual / 1000}`);
  return atual;
}

/** Hora de Brasília do dia (AAAA-MM-DD) */
export const hora = (dia, h, m = 0) => { const [a, b, c] = dia.split("-").map(Number); return new Date(Date.UTC(a, b - 1, c, h + 3, m)); };
export const hhmm = (d = agoraDoDia()) => new Date(d.getTime() - 3 * 3600_000).toISOString().slice(11, 16);
/** O ambiente do servidor com o relógio do dia (o relógio que só anda, dos prazos internos, continua o de verdade) */
export const ambienteFaketime = () => ({
  LD_PRELOAD: "/usr/lib/x86_64-linux-gnu/faketime/libfaketime.so.1", FAKETIME_TIMESTAMP_FILE: ARQUIVO, FAKETIME_NO_CACHE: "1", FAKETIME_DONT_FAKE_MONOTONIC: "1",
});

/** Roda na página antes de tudo: o `Date` com o deslocamento, trocado na hora por `window.__acertar(ms)`. */
export const scriptRelogio = (ms) => `(() => {
  const R = Date; let d = ${ms};
  try { const g = localStorage.getItem("__robo_relogio"); if (g != null) d = Number(g); } catch {}
  class D extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + d); } static now() { return R.now() + d; } static [Symbol.hasInstance](x) { return x instanceof R; } }
  window.Date = D; window.__acertar = (n) => { d = n; try { localStorage.setItem("__robo_relogio", String(n)); } catch {} };
})();`;
