/**
 * O VEÍCULO E OS LITROS DA DESPESA DE CAMPO: regras puras (app, escritório, servidor e testes).
 *
 *  - O veículo existe no combustível, no pedágio e no estacionamento. Ele nasce preenchido com o do dia: o do último
 *    checklist que o colaborador fez naquele dia; sem checklist, o veículo padrão dele. No dia do "não vou usar o
 *    veículo", nenhum.
 *  - Os litros existem só no combustível e são opcionais: nunca impedem o lançamento.
 */
import { z } from "zod";

export const CATEGORIAS_COM_VEICULO = ["COMBUSTIVEL", "PEDAGIO", "ESTACIONAMENTO"] as const;
export const pedeVeiculo = (categoria: string | null | undefined) => (CATEGORIAS_COM_VEICULO as readonly string[]).includes(categoria ?? "");
export const pedeLitros = (categoria: string | null | undefined) => categoria === "COMBUSTIVEL";

export interface VeiculoOpcao { id: string; placa: string; modelo: string }
export interface VeiculosDaDespesa {
  /** Os veículos em uso da empresa, por placa */
  lista: VeiculoOpcao[];
  /** O veículo de cada dia com checklist (null = o colaborador disse que não usaria) */
  porDia: Record<string, string | null>;
  /** O veículo padrão do colaborador */
  padrao: string | null;
}
export const nomeDoVeiculo = (v: Pick<VeiculoOpcao, "placa" | "modelo">) => [v.placa, v.modelo].filter(Boolean).join(" · ");

/** O veículo que a despesa daquele dia já traz ("" = nenhum) */
export function veiculoDoDia(v: Pick<VeiculosDaDespesa, "porDia" | "padrao"> | null | undefined, dia: string): string {
  if (!v) return "";
  return (dia in v.porDia ? v.porDia[dia] : v.padrao) ?? "";
}

export const MSG_VEICULO_INVALIDO = "Veículo não encontrado. Escolha outro.";
export const LITROS_MAX = 1000;
export const MSG_LITROS = `Informe os litros do cupom, até ${LITROS_MAX.toLocaleString("pt-BR")}.`;
const ateTresCasas = (n: number) => Math.abs(n * 1000 - Math.round(n * 1000)) < 1e-6;
export const litrosValidos = (n: number) => Number.isFinite(n) && n > 0 && n <= LITROS_MAX && ateTresCasas(n);

/** Os litros como estão no cupom: "45,32" e "45.320" (o ponto da bomba é decimal, nunca milhar). Vazio = null; ilegível = NaN */
export function lerLitros(texto: string): number | null {
  const t = texto.trim().replace(/\s*(l|lt|litros?)\.?$/i, "").replace(",", ".");
  if (!t) return null;
  return /^\d*\.?\d+$|^\d+\.$/.test(t) ? Number(t) : Number.NaN;
}
const numero = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
/** "45,32" para o campo */
export const litrosParaCampo = (n: number | null | undefined) => (n == null ? "" : numero(n).replace(/\./g, ""));
/** "45,32 L" */
export const textoLitros = (n: number) => `${numero(n)} L`;

/** Os dois campos do envio. Ausente = o app de antes não conhece o campo; null = a pessoa deixou vazio */
export const camposVeiculoDespesa = {
  litros: z.number({ invalid_type_error: MSG_LITROS }).refine(litrosValidos, MSG_LITROS).nullable().optional(),
  veiculoId: z.string().min(1).max(64).nullable().optional(),
};
