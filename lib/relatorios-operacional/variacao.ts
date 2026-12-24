import type { Periodo } from "@/lib/periodo";

const DIA_MS = 86_400_000;
const utc = (dia: string) => new Date(`${dia}T00:00:00Z`).getTime();
const chave = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Os mesmos dias logo antes do período (7 dias comparam com os 7 anteriores). Sem começo ou fim, não há o que comparar. */
export function diasAnteriores(dias: Periodo["dias"]): { de: string; ate: string } | null {
  if (!dias?.de || !dias.ate) return null;
  const n = Math.round((utc(dias.ate) - utc(dias.de)) / DIA_MS) + 1;
  return { de: chave(utc(dias.de) - n * DIA_MS), ate: chave(utc(dias.de) - DIA_MS) };
}

/** "+12% ante o anterior". Sem valor antes (ou zero), nada: não há percentual sobre zero. */
export function textoVariacao(atual: number | null | undefined, anterior: number | null | undefined): string | undefined {
  if (atual == null || !anterior) return undefined;
  const pct = Math.round(((atual - anterior) / anterior) * 100);
  return `${pct > 0 ? "+" : ""}${pct.toLocaleString("pt-BR")}% ante o anterior`;
}
