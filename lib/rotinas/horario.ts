/**
 * O horário das rotinas agendadas (cron do vercel.json, em UTC): quando a rotina deveria ter rodado pela última vez.
 * Só o que o vercel.json usa: minuto e hora com lista, faixa e passo ("0-2,9-23", "a cada 15"), e o dia da semana.
 */
import { cronsDaRotina, type DefRotina } from "@/lib/rotinas/catalogo";

const DIA_MS = 86_400_000;

function valores(campo: string, max: number): number[] {
  const s = new Set<number>();
  for (const parte of campo.split(",")) {
    const [faixa, passo] = parte.split("/");
    const [de, ate] = faixa === "*" ? [0, max] : faixa.split("-").map(Number);
    const fim = ate ?? (passo ? max : de);
    for (let v = de; v <= fim; v += Number(passo ?? 1) || 1) s.add(v);
  }
  return [...s].filter((v) => v >= 0 && v <= max).sort((a, b) => a - b);
}

/** O último horário previsto até `limite` (inclusive), olhando até 8 dias para trás. Sem agendador: null */
export function ultimoHorarioPrevisto(d: Pick<DefRotina, "cron">, limite: Date): Date | null {
  let melhor: number | null = null;
  for (const cron of cronsDaRotina(d)) {
    const [min, hora, , , semana] = cron.split(" ");
    const minutos = valores(min, 59), horas = valores(hora, 23);
    const dias = new Set(valores(semana, 7).map((x) => x % 7));
    const meiaNoite = Math.floor(limite.getTime() / DIA_MS) * DIA_MS;
    busca: for (let k = 0; k <= 8; k++) {
      const dia = meiaNoite - k * DIA_MS;
      if (!dias.has(new Date(dia).getUTCDay())) continue;
      for (const h of [...horas].reverse()) for (const m of [...minutos].reverse()) {
        const t = dia + (h * 60 + m) * 60_000;
        if (t <= limite.getTime()) { if (melhor === null || t > melhor) melhor = t; break busca; }
      }
    }
  }
  return melhor === null ? null : new Date(melhor);
}
