/**
 * O valor de um orçamento onde ele aparece com um número só (ficha, lista, quadros, exportação e portal).
 *
 * A proposta de contrato pode ir sem itens: o que o cliente aprova é o valor mensal, e o total dos itens é zero. Mostrar
 * o zero diz que o contrato não vale nada. Com itens, vale o total deles, como em qualquer orçamento. Puro.
 */
import { round2 } from "@/lib/orcamentos/calculo";

export interface OrcamentoComValor { tipo: string; totalGeral: unknown; valorMensal?: unknown }

const num = (v: unknown) => Number(v ?? 0) || 0;

/** O valor mensal está no lugar do total? (o rótulo da tela muda junto) */
export const valeOValorMensal = (o: OrcamentoComValor) => o.tipo === "PROPOSTA_CONTRATO" && num(o.totalGeral) === 0 && num(o.valorMensal) > 0;

export const valorDaNegociacao = (o: OrcamentoComValor): number => round2(valeOValorMensal(o) ? num(o.valorMensal) : num(o.totalGeral));

/** O mesmo recorte no banco: as propostas que somam pelo valor mensal */
export const PROPOSTA_SEM_ITENS = { tipo: "PROPOSTA_CONTRATO" as const, totalGeral: 0 };
