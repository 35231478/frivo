/** Os itens fixos do colaborador (assiduidade, gratificação, comissão, pró-labore) e os ajustes de um mês: regras puras */
import { chaveCategoria } from "@/lib/financeiro/plano-categorias";

export const MAX_ITENS_FIXOS = 20;
/** Os ajustes que valem só no mês */
export const AJUSTE_ITEM_FORA = "ITEM_FORA";
export const AJUSTE_PAGO_EM = "PAGO_EM";

/** O pró-labore não tem encargo de CLT, qualquer que seja a marca da tela */
export const ehProLabore = (nome: string | null | undefined) => /^pro.?labore\b/.test(chaveCategoria(nome ?? ""));
