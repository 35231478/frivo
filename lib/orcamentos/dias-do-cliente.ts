/**
 * Os dias que o cliente indica ao aprovar pelo link (opcional): até três dias e o período. É só uma preferência: aparece
 * na OS a agendar e no aviso a quem agenda. Nada marca a agenda sozinho.
 */
import { z } from "zod";
import { chaveDiaCivil, chaveHojeBR, diaCivilDeChave } from "@/lib/fuso";

export const MAX_DIAS = 3;
const MAX_A_FRENTE = 365;
export const PERIODOS = [{ id: "MANHA", rotulo: "Manhã" }, { id: "TARDE", rotulo: "Tarde" }] as const;
export type Periodo = (typeof PERIODOS)[number]["id"];
export interface DiasDoCliente { dias: string[]; periodo: Periodo | null }
export const SEM_DIAS: DiasDoCliente = { dias: [], periodo: null };

/** O dia ("AAAA-MM-DD") que o cliente pode indicar: de hoje (em Brasília) até um ano à frente */
export function problemaNoDia(dia: string, agora: Date = new Date()): string | null {
  const d = diaCivilDeChave(dia);
  if (!d || chaveDiaCivil(d) !== dia) return "Data inválida: confira o dia.";
  if (dia < chaveHojeBR(0, agora)) return "Este dia já passou. Escolha outro.";
  if (dia > chaveHojeBR(MAX_A_FRENTE, agora)) return "Escolha um dia nos próximos 12 meses.";
  return null;
}

/** Sem vazios nem repetidos, do primeiro para o último */
export const arrumarDias = (dias: readonly string[]) => [...new Set(dias.filter(Boolean))].sort();

/** O que a aprovação pelo link aceita. Quem não indicou não manda nada */
export const diasDoClienteSchema = z.object({
  dias: z.array(z.string().max(10)).max(MAX_DIAS, `Indique até ${MAX_DIAS} dias.`).default([]).transform(arrumarDias)
    .superRefine((dias, ctx) => { const p = dias.map((d) => problemaNoDia(d)).find(Boolean); if (p) ctx.addIssue({ code: z.ZodIssueCode.custom, message: p }); }),
  periodo: z.enum(["MANHA", "TARDE"], { message: "Período inválido. Escolha manhã ou tarde." }).nullish().transform((p) => p ?? null),
});

const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
/** "12/01 (ter)" */
function textoDoDia(dia: string): string | null {
  const d = diaCivilDeChave(dia);
  return d && `${dia.slice(8, 10)}/${dia.slice(5, 7)} (${SEMANA[d.getUTCDay()]})`;
}

/** "12/01 (ter), 13/01 (qua), pela manhã". Nada indicado: nulo */
export function textoDosDias(o: { diasIndicados?: readonly string[] | null; periodoIndicado?: string | null }): string | null {
  const dias = (o.diasIndicados ?? []).map(textoDoDia).filter(Boolean);
  const periodo = o.periodoIndicado === "MANHA" ? "pela manhã" : o.periodoIndicado === "TARDE" ? "à tarde" : null;
  const t = [...dias, periodo].filter(Boolean).join(", ");
  return t ? t[0].toUpperCase() + t.slice(1) : null;
}

/** Na OS: só enquanto há visita a marcar. Aprovação desfeita, a indicação dela não vale mais */
export function diasParaAgendar(
  origem: { status?: string; diasIndicados?: readonly string[] | null; periodoIndicado?: string | null } | null | undefined,
  os: { status: string; atividades?: readonly { status: string; dataAgendada?: unknown }[] },
): string | null {
  if (!origem || origem.status !== "APROVADO" || ["CONCLUIDA", "CANCELADA"].includes(os.status)) return null;
  const visitas = (os.atividades ?? []).filter((a) => a.status !== "CANCELADA");
  return visitas.some((a) => a.dataAgendada) ? null : textoDosDias(origem);
}
