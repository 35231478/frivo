/**
 * Frente F, item 3: PEDIDO DE COMPRA RECORRENTE (as regras puras; o servidor em lib/compras/recorrencia-server).
 *
 * A regra gera um pedido "Solicitado" com os itens dela a cada período, a partir da próxima data: toda semana, a cada
 * 15 dias ou todo mês (e "a cada N" períodos). O cron do dia gera as que vencem hoje (ou antes, se o cron falhou) e
 * avança a próxima data para depois de hoje: um atraso nunca gera dois pedidos de uma vez.
 */
import { z } from "zod";
import { MSG_CASAS, quantidadeCabe } from "@/lib/compras/item-medida";
import { FATOR_MAX } from "@/lib/estoque/preco";

export type Frequencia = "SEMANAL" | "QUINZENAL" | "MENSAL";
export const FREQUENCIAS: readonly Frequencia[] = ["SEMANAL", "QUINZENAL", "MENSAL"];
export const LABEL_FREQUENCIA: Record<Frequencia, string> = { SEMANAL: "Toda semana", QUINZENAL: "A cada 15 dias", MENSAL: "Todo mês" };

/**
 * "2027-01-31" + período (dias em UTC; o mês fica no último dia quando o dia não existe: 31/01 → 28/02). `diaBase` é o
 * dia escolhido na regra: sem ele, a regra do dia 31 passava por 28/02 e ficava no dia 28 para sempre.
 */
export function somarPeriodo(dia: string, frequencia: Frequencia, intervalo = 1, diaBase?: number | null): string {
  const [a, m, d] = dia.split("-").map(Number);
  const n = Math.max(1, Math.floor(intervalo));
  if (frequencia === "MENSAL") {
    const alvo = new Date(Date.UTC(a, m - 1 + n, 1));
    const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
    alvo.setUTCDate(Math.min(diaBase ?? d, ultimo));
    return alvo.toISOString().slice(0, 10);
  }
  const dias = (frequencia === "SEMANAL" ? 7 : 15) * n;
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

/**
 * A próxima data depois de gerar no dia `hoje`: a partir da data que venceu, soma períodos até passar de hoje. O mês
 * conta sempre do dia original (31/01 → 28/02 → 31/03), por isso a conta parte da data de origem.
 */
export function proximaDepoisDe(origem: string, hoje: string, frequencia: Frequencia, intervalo = 1, diaBase?: number | null): string {
  let k = 1;
  let p = somarPeriodo(origem, frequencia, intervalo, diaBase);
  while (p <= hoje && k < 1000) { k++; p = somarPeriodo(origem, frequencia, intervalo * k, diaBase); }
  return p;
}

/** O dia do mês da regra: o guardado, enquanto a próxima data combina com ele (31 → 28/02); senão, o da próxima data */
export function diaBaseDaRegra(proximaEm: string, guardado: number | null | undefined): number {
  const [a, m, d] = proximaEm.split("-").map(Number);
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return guardado != null && Math.min(guardado, ultimo) === d ? guardado : d;
}

/** Vence hoje? Ativa, com a próxima data até hoje e dentro do fim (inclusivo) */
export const venceHoje = (r: { ativo: boolean; proximaEm: string; fimEm: string | null }, hoje: string) =>
  r.ativo && r.proximaEm <= hoje && (!r.fimEm || r.proximaEm <= r.fimEm);

/** "Toda semana", "A cada 2 meses", "A cada 30 dias"… */
export function textoFrequencia(f: Frequencia, intervalo: number): string {
  if (intervalo <= 1) return LABEL_FREQUENCIA[f];
  if (f === "MENSAL") return `A cada ${intervalo} meses`;
  if (f === "SEMANAL") return `A cada ${intervalo} semanas`;
  return `A cada ${intervalo * 15} dias`;
}

const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida. Confira o dia, o mês e o ano.");
const num = (min: number, max: number, msg: string) => z.preprocess((v) => (typeof v === "string" ? Number(v.replace(",", ".")) : v), z.number({ invalid_type_error: msg }).finite(msg).min(min, msg).max(max, msg));

export const recorrenciaSchema = z.object({
  nome: z.string().trim().min(2, "Dê um nome (ex.: Reposição mensal de fluido refrigerante).").max(120),
  fornecedorId: z.string().max(64).nullable().optional(),
  compradorId: z.string().max(64).nullable().optional(),
  motivo: z.string().trim().max(200).nullable().optional(),
  observacao: z.string().trim().max(2000).nullable().optional(),
  frequencia: z.enum(["SEMANAL", "QUINZENAL", "MENSAL"]),
  intervalo: num(1, 12, "De 1 a 12."),
  proximaEm: dia,
  fimEm: dia.nullable().optional(),
  ativo: z.boolean().default(true),
  itens: z.array(z.object({
    produtoId: z.string().max(64).nullable().optional(),
    descricao: z.string().trim().min(1, "Descreva o item.").max(300),
    quantidade: num(0.001, 1_000_000, "Quantidade inválida. Confira o campo.").refine(quantidadeCabe, MSG_CASAS),
    unidade: z.string().trim().min(1).max(10).default("un"),
    /** Conversão de unidade de medida: 1 [unidade] = fator [unidade do produto] */
    fatorConversao: z.preprocess((v) => (v === "" || v === undefined ? null : v), num(0.000001, FATOR_MAX, "Conversão inválida. Confira o campo.").nullable()),
    valorEstimado: z.preprocess((v) => (v === "" || v === undefined ? null : v), num(0, 10_000_000, "Valor inválido. Confira o campo.").nullable()),
  })).min(1, "Inclua pelo menos um item.").max(200),
}).superRefine((d, ctx) => {
  if (d.fimEm && d.fimEm < d.proximaEm) ctx.addIssue({ code: "custom", path: ["fimEm"], message: "O fim não pode ser antes da próxima data. Confira as datas." });
});
export type DadosRecorrencia = z.infer<typeof recorrenciaSchema>;
