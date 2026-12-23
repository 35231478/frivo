/** Filtro por data da lista de Formulários (Data de criação e Data de atualização, como no Field) */
import { anoBR, inicioDiaBR, inicioHojeBR } from "@/lib/fuso";

export type PeriodoData = "" | "hoje" | "7d" | "30d" | "90d" | "ano";

export const PERIODOS_DATA: readonly { id: Exclude<PeriodoData, "">; rotulo: string }[] = [
  { id: "hoje", rotulo: "Hoje" },
  { id: "7d", rotulo: "Últimos 7 dias" },
  { id: "30d", rotulo: "Últimos 30 dias" },
  { id: "90d", rotulo: "Últimos 90 dias" },
  { id: "ano", rotulo: "Este ano" },
];

const DIAS: Record<"7d" | "30d" | "90d", number> = { "7d": 7, "30d": 30, "90d": 90 };

/** A data cai no período? Sem período, tudo entra; sem data, só entra sem período. Conta pelo dia de Brasília. */
export function dentroDoPeriodo(iso: string | null | undefined, periodo: PeriodoData, agora = new Date()): boolean {
  if (!periodo) return true;
  if (!iso) return false;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  if (periodo === "hoje") return d >= inicioHojeBR(agora);
  if (periodo === "ano") return d >= inicioDiaBR(anoBR(agora), 0, 1);
  return d >= inicioHojeBR(agora, 1 - DIAS[periodo]);
}
