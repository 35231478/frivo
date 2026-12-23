import { z } from "zod";
import { despesaEscritorioSchema } from "@/lib/tecnico/despesas";

/**
 * A DESPESA LANÇADA PELO ESCRITÓRIO na OS (aba Despesas › Adicionar despesa). As regras são as do app
 * (lib/tecnico/despesas), com duas diferenças do escritório, iguais ao Field:
 *  - a observação vai até 5.000 caracteres (no app, a descrição curta continua com o limite dela);
 *  - o comprovante é opcional: sem ele, a despesa entra e leva a etiqueta "Sem comprovante". No app, a política
 *    "Exigir a foto do cupom" continua valendo.
 */
export const OBSERVACAO_MAX_ESCRITORIO = 5000;
export const SEM_COMPROVANTE = "Sem comprovante";

const base = despesaEscritorioSchema.innerType();
export const despesaOsEscritorioSchema = base.extend({
  descricao: z.string().trim().max(OBSERVACAO_MAX_ESCRITORIO, "A observação vai até 5.000 caracteres.").optional(),
}).refine((d) => d.categoria !== "OUTROS" || (d.descricao ?? "").trim().length >= 3, { message: "Em Outros, descreva a despesa.", path: ["descricao"] });
