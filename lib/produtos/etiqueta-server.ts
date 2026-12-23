import { z } from "zod";
import { CAMPOS_ETIQUETA, CHAVES_TAMANHO_ETIQUETA, MAX_COPIAS_ETIQUETA, MAX_ETIQUETAS_PRODUTO, type ConfigEtiqueta, type DadosEtiqueta } from "@/lib/produtos/etiqueta";

const id = z.string().min(1).max(40);
export const configEtiquetaSchema = z.object({
  ids: z.array(id).min(1, "Nenhum produto na impressão.").max(MAX_ETIQUETAS_PRODUTO, `Até ${MAX_ETIQUETAS_PRODUTO} produtos por impressão.`),
  tamanho: z.enum(CHAVES_TAMANHO_ETIQUETA),
  dados: z.object(Object.fromEntries(CAMPOS_ETIQUETA.map((c) => [c, z.boolean()])) as Record<keyof DadosEtiqueta, z.ZodBoolean>),
  porProduto: z.boolean(),
  copias: z.number().int().min(1).max(MAX_COPIAS_ETIQUETA),
  quantidades: z.record(id, z.number().int().min(0).max(MAX_COPIAS_ETIQUETA)),
});
export const impressaoSchema = z.object({
  nome: z.string({ required_error: "Informar o nome da impressão." }).trim().min(1, "Informar o nome da impressão.").max(80, "Nome: até 80 caracteres."),
  config: configEtiquetaSchema,
});
/** A configuração gravada; null = não serve mais */
export const lerConfigEtiqueta = (v: unknown): ConfigEtiqueta | null => { const r = configEtiquetaSchema.safeParse(v); return r.success ? (r.data as ConfigEtiqueta) : null; };
