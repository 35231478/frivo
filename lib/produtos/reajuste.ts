/**
 * Frente F (item 4): ATUALIZAR O PREÇO DE VENDA EM LOTE. Regra pura (sem banco), usada pela rota e pela janela.
 *
 * Como muda o preço de venda (o "Valor de venda" do produto):
 *  - PERCENTUAL: + ou − um percentual sobre o preço atual (10 = 10% acima; −5 = 5% abaixo);
 *  - VALOR: soma (ou subtrai, se negativo) um valor em R$ ao preço atual;
 *  - DEFINIR: o mesmo preço para todos.
 * Sempre em centavos e nunca negativo. Produto sem preço só muda em DEFINIR (não há o que aumentar).
 * Cada lote vira um registro (produto_reajustes_preco) com o antes e o depois de cada produto: dá para desfazer.
 */
import { z } from "zod";

export const TIPOS_REAJUSTE = ["PERCENTUAL", "VALOR", "DEFINIR"] as const;
export type TipoReajuste = (typeof TIPOS_REAJUSTE)[number];

/** O máximo de produtos num lote (a seleção em massa vai até 2.000) */
export const MAX_PRODUTOS_REAJUSTE = 2000;

const centavos = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** O preço novo; null = este produto não muda (sem preço para aumentar) */
export function precoReajustado(antes: number | null, tipo: TipoReajuste, valor: number): number | null {
  if (tipo === "DEFINIR") return Math.max(0, centavos(valor));
  if (antes == null) return null;
  const novo = tipo === "PERCENTUAL" ? antes * (1 + valor / 100) : antes + valor;
  return Math.max(0, centavos(novo));
}

export const reajusteSchema = z.object({
  ids: z.array(z.string().min(1).max(40)).min(1, "Selecione ao menos um produto.").max(MAX_PRODUTOS_REAJUSTE, `No máximo ${MAX_PRODUTOS_REAJUSTE} produtos por vez.`),
  tipo: z.enum(TIPOS_REAJUSTE, { errorMap: () => ({ message: "Escolha como mudar o preço." }) }),
  valor: z.coerce.number({ invalid_type_error: "Informe o valor." }).finite("Informe o valor."),
  motivo: z.string().trim().max(200).optional().transform((v) => v || null),
  /** true = só calcula (prévia), não grava */
  previa: z.boolean().optional(),
}).superRefine((d, ctx) => {
  if (d.tipo === "PERCENTUAL" && (d.valor === 0 || d.valor <= -100 || d.valor > 1000)) {
    ctx.addIssue({ code: "custom", path: ["valor"], message: "Percentual entre −99,99% e +1000% (e diferente de zero)." });
  }
  if (d.tipo === "VALOR" && (d.valor === 0 || Math.abs(d.valor) > 1_000_000)) {
    ctx.addIssue({ code: "custom", path: ["valor"], message: "Informe um valor diferente de zero." });
  }
  if (d.tipo === "DEFINIR" && (d.valor < 0 || d.valor > 10_000_000)) {
    ctx.addIssue({ code: "custom", path: ["valor"], message: "O preço não pode ser negativo." });
  }
});
export type DadosReajuste = z.infer<typeof reajusteSchema>;

/** "10% acima", "R$ 5,00 abaixo", "R$ 49,90 para todos" */
export function textoDoReajuste(tipo: TipoReajuste, valor: number): string {
  const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  if (tipo === "DEFINIR") return `${brl(valor)} para todos`;
  if (tipo === "PERCENTUAL") return `${Math.abs(valor).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}% ${valor < 0 ? "abaixo" : "acima"}`;
  return `${brl(Math.abs(valor))} ${valor < 0 ? "abaixo" : "acima"}`;
}

/** Item gravado no reajuste (o JSON `itens`) */
export interface ItemReajuste { produtoId: string; antes: number | null; depois: number }

/** Lê o JSON gravado, ignorando o que não tiver a forma certa */
export function itensDoReajuste(json: unknown): ItemReajuste[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((i) => {
    const o = i as Record<string, unknown>;
    if (typeof o?.produtoId !== "string" || typeof o.depois !== "number") return [];
    return [{ produtoId: o.produtoId, antes: typeof o.antes === "number" ? o.antes : null, depois: o.depois }];
  });
}
