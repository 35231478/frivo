import { z } from "zod";
import { camposVeiculoDespesa } from "@/lib/execucao/veiculo-despesa";
import { CATEGORIAS_DESPESA, VALOR_MAX, type CategoriaDespesa } from "@/lib/tecnico/despesas";

/**
 * O ESCRITÓRIO CORRIGE O VALOR, A CATEGORIA, OS LITROS E O VEÍCULO da despesa de campo antes de pagar (decisão do Edione, 22/12), com o motivo.
 * O que o colaborador lançou fica no histórico e ele é avisado. A tela e o servidor (./corrigir-despesa-server) usam o mesmo.
 *  - "A aprovar": sempre;
 *  - aprovada, do bolso: enquanto a conta do reembolso não foi paga (nem em parte); a conta é refeita com o valor novo;
 *  - aprovada, paga pela empresa: a conta já nasceu paga: primeiro desaprovar (que estorna).
 */
export const ACAO_CORRIGIDA = "CORRIGIDA";
export const MSG_CORRIGIR_RECUSADA = "A despesa foi recusada. Reabra antes de corrigir.";
export const MSG_CORRIGIR_PAGA = "A conta desta despesa já foi paga. Desaprove a despesa para corrigir.";
export const MSG_CORRIGIR_NADA = "Nenhum campo foi alterado.";

const IDS = CATEGORIAS_DESPESA.map((c) => c.id) as [CategoriaDespesa, ...CategoriaDespesa[]];
export const correcaoSchema = z.object({
  valor: z.number({ required_error: "Informe o valor.", invalid_type_error: "Informe o valor." }).positive("Informe o valor.")
    .max(VALOR_MAX, `No máximo R$ ${VALOR_MAX.toLocaleString("pt-BR")}.`).refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, "Use no máximo 2 casas decimais."),
  categoria: z.enum(IDS, { errorMap: () => ({ message: "Escolha a categoria." }) }),
  ...camposVeiculoDespesa,
  motivo: z.string({ required_error: "Informe o motivo da correção." }).trim().min(3, "Informe o motivo da correção.").max(300),
}).strict();
export type CorrecaoDespesa = z.infer<typeof correcaoSchema>;

/** A conta do reembolso ainda não foi paga, nem em parte. A atrasada (VENCIDO, marcada pelo painel) também está por pagar. */
export const reembolsoPorPagar = (c: { status: string; pago?: number }) => (c.status === "PENDENTE" || c.status === "VENCIDO") && !(c.pago ?? 0);

export interface DespesaParaCorrigir {
  status: string; pagamento: string;
  /** A conta já paga (pela empresa) ou a antiga do reembolso */
  contaPagar: unknown | null;
  reembolso: { status: string; pago?: number } | null;
}
/** Por que a despesa não pode ser corrigida (null = pode) */
export function bloqueioDaCorrecao(d: DespesaParaCorrigir): string | null {
  if (d.status === "PENDENTE") return null;
  if (d.status === "RECUSADA") return MSG_CORRIGIR_RECUSADA;
  if (d.pagamento !== "PROPRIO" || d.contaPagar || !d.reembolso) return MSG_CORRIGIR_PAGA;
  return reembolsoPorPagar(d.reembolso) ? null : MSG_CORRIGIR_PAGA;
}
