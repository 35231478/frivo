/**
 * EMPENHOS do contrato com órgão público ou Sistema S: o órgão só paga o que está empenhado. Arquivo puro (tela, servidor
 * e testes). O saldo nunca é digitado nem gravado: valor − anulado − as faturas ligadas (a cancelada não conta).
 */
import { z } from "zod";
import { diaCivilDeChave } from "@/lib/fuso";
import { formatarMoeda } from "@/lib/utils";

export const TIPOS_EMPENHO = { ORDINARIO: "Ordinário", ESTIMATIVO: "Estimativo", GLOBAL: "Global" } as const;
export type TipoEmpenho = keyof typeof TIPOS_EMPENHO;

const VALOR_MAX = 999_999_999_999;
/** O formulário chega em multipart (pode ter arquivo): tudo é texto */
const dinheiro = (minimo: "zero" | "positivo") => z.preprocess((v) => (v === "" || v == null ? (minimo === "zero" ? 0 : NaN) : Number(v)),
  minimo === "zero" ? z.number({ message: "Informe um valor" }).min(0, "Informe um valor a partir de zero").max(VALOR_MAX, "Valor muito alto")
    : z.number({ message: "Informe o valor" }).positive("Informe um valor maior que zero").max(VALOR_MAX, "Valor muito alto"));

export const empenhoSchema = z.object({
  numero: z.string({ message: "Informe o número" }).transform((v) => v.replace(/\s+/g, " ").trim()).pipe(z.string().min(1, "Informe o número").max(60, "Use até 60 caracteres")),
  tipo: z.preprocess((v) => v || null, z.enum(["ORDINARIO", "ESTIMATIVO", "GLOBAL"], { message: "Escolha o tipo da lista" }).nullable()),
  data: z.string({ message: "Informe a data" }).refine((v) => diaCivilDeChave(v)?.toISOString().slice(0, 10) === v, "Informe a data"),
  valor: dinheiro("positivo"),
  valorAnulado: dinheiro("zero"),
  observacao: z.preprocess((v) => (typeof v === "string" && v.trim() ? v.trim() : null), z.string().max(500, "Use até 500 caracteres").nullable()),
}).refine((e) => e.valorAnulado <= e.valor, { path: ["valorAnulado"], message: "O valor anulado passa do valor do empenho" });
export type EmpenhoEntrada = z.infer<typeof empenhoSchema>;

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** O que as faturas ligadas tiraram do empenho: o valor da nota (já sem a glosa), com os impostos retidos dentro */
export const faturadoDoEmpenho = (faturas: readonly { status: string; valorLiquido: number }[]) =>
  r2(faturas.filter((f) => f.status !== "CANCELADA").reduce((s, f) => s + f.valorLiquido, 0));
export const saldoDoEmpenho = (e: { valor: number; valorAnulado: number }, faturado: number) => r2(e.valor - e.valorAnulado - faturado);

export interface EmpenhoParaVer {
  id: string; numero: string; tipo: TipoEmpenho | null; data: string; valor: number; valorAnulado: number; observacao: string | null; arquivoNome: string | null;
  faturado: number; saldo: number; faturas: { id: string; numero: string }[];
}
export const totaisDosEmpenhos = (l: readonly EmpenhoParaVer[]) => ({
  empenhado: r2(l.reduce((s, e) => s + e.valor - e.valorAnulado, 0)), faturado: r2(l.reduce((s, e) => s + e.faturado, 0)), saldo: r2(l.reduce((s, e) => s + e.saldo, 0)),
});

/** Só avisa, nunca trava: o reforço do empenho pode chegar depois da fatura */
export const avisoDeSaldo = (e: Pick<EmpenhoParaVer, "numero" | "saldo">): string | null =>
  e.saldo < 0 ? `As faturas passam do empenho ${e.numero} em ${formatarMoeda(-e.saldo)}. Peça o reforço ao órgão.` : null;

/** A glosa é o desconto da fatura além do desconto do próprio contrato (a mesma conta do quadro Execução do contrato) */
export const glosaDaFatura = (descontoDaFatura: number, descontoDoContrato: number) => r2(Math.max(0, descontoDaFatura - descontoDoContrato));

export const empenhoDaFaturaSchema = z.object({
  empenhoId: z.string().max(60).nullable().transform((v) => v || null).optional(),
  glosaMotivo: z.string().trim().max(500, "Use até 500 caracteres").nullable().transform((v) => v || null).optional(),
});
