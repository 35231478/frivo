/**
 * Frente F (item 4): ATUALIZAR O PREÇO DE VENDA EM LOTE. Regra pura (sem banco), usada pela rota e pela janela.
 *
 * Como muda o preço de venda (o "Valor de venda" do produto):
 *  - PERCENTUAL: + ou − um percentual sobre o preço atual (10 = 10% acima; −5 = 5% abaixo);
 *  - VALOR: soma (ou subtrai, se negativo) um valor em R$ ao preço atual;
 *  - DEFINIR: o mesmo preço para todos;
 *  - MARGEM: o preço que dá a margem pedida SOBRE A VENDA, a partir do custo médio (lib/estoque/preco);
 *  - INDIVIDUAL: só os preços digitados produto a produto (`precos`), que também valem por cima dos outros tipos.
 * O preço calculado pode terminar em ,00, ,90 ou ,99 (sempre para cima); o digitado fica como foi digitado.
 * Sempre em centavos e nunca negativo. Produto sem preço só muda em DEFINIR (não há o que aumentar).
 * Cada lote vira um registro (produto_reajustes_preco) com o antes e o depois de cada produto: dá para desfazer.
 */
import { round2 as centavos } from "@/lib/arredondar";
import { z } from "zod";
import { MARGEM_MAX, precoPorMargem } from "@/lib/estoque/preco";

export const TIPOS_REAJUSTE = ["PERCENTUAL", "VALOR", "DEFINIR", "MARGEM", "INDIVIDUAL"] as const;
export type TipoReajuste = (typeof TIPOS_REAJUSTE)[number];

/** O máximo de produtos num lote (a seleção em massa vai até 2.000) */
export const MAX_PRODUTOS_REAJUSTE = 2000;


export const ARREDONDAMENTOS = ["NENHUM", "INTEIRO", "NOVENTA", "NOVENTA_E_NOVE"] as const;
export type Arredondamento = (typeof ARREDONDAMENTOS)[number];
export const LABEL_ARREDONDAMENTO: Record<Arredondamento, string> = {
  NENHUM: "Sem arredondamento", INTEIRO: "Terminar em ,00", NOVENTA: "Terminar em ,90", NOVENTA_E_NOVE: "Terminar em ,99",
};
const FINAL_EM_CENTAVOS: Record<Exclude<Arredondamento, "NENHUM">, number> = { INTEIRO: 0, NOVENTA: 90, NOVENTA_E_NOVE: 99 };

/** O próximo preço, para cima, com o final escolhido (12,30 → 12,90; 12,95 → 13,90). Zero continua zero. */
export function arredondarPreco(preco: number, como: Arredondamento = "NENHUM"): number {
  const c = Math.round(preco * 100);
  if (como === "NENHUM" || c <= 0) return centavos(preco);
  const fim = FINAL_EM_CENTAVOS[como];
  const base = Math.floor(c / 100) * 100 + fim;
  return (base >= c ? base : base + 100) / 100;
}

/** O preço novo; null = este produto não muda (sem preço para aumentar, ou sem custo para a margem) */
export function precoReajustado(antes: number | null, tipo: TipoReajuste, valor: number, extra: { custo?: number | null; arredondar?: Arredondamento } = {}): number | null {
  if (tipo === "INDIVIDUAL") return antes;
  if (tipo === "MARGEM") {
    const p = precoPorMargem(extra.custo, valor);
    return p == null ? null : arredondarPreco(p, extra.arredondar);
  }
  if (tipo === "DEFINIR") return arredondarPreco(Math.max(0, valor), extra.arredondar);
  if (antes == null) return null;
  const novo = tipo === "PERCENTUAL" ? antes * (1 + valor / 100) : antes + valor;
  return arredondarPreco(Math.max(0, novo), extra.arredondar);
}

export const reajusteSchema = z.object({
  ids: z.array(z.string().min(1).max(40)).min(1, "Selecione ao menos um produto.").max(MAX_PRODUTOS_REAJUSTE, `No máximo ${MAX_PRODUTOS_REAJUSTE} produtos por vez.`),
  tipo: z.enum(TIPOS_REAJUSTE, { errorMap: () => ({ message: "Escolha como mudar o preço." }) }),
  valor: z.coerce.number({ invalid_type_error: "Informe o valor." }).finite("Informe o valor."),
  motivo: z.string().trim().max(200).optional().transform((v) => v || null),
  arredondar: z.enum(ARREDONDAMENTOS).optional(),
  /** Preço digitado para um produto (id → preço): vale no lugar do calculado */
  precos: z.record(z.string(), z.number().min(0, "O preço não pode ser negativo. Informe zero ou mais.").max(10_000_000)).optional(),
  /** true = só calcula (prévia), não grava */
  previa: z.boolean().optional(),
}).superRefine((d, ctx) => {
  if (d.tipo === "PERCENTUAL" && (d.valor === 0 || d.valor <= -100 || d.valor > 1000)) {
    ctx.addIssue({ code: "custom", path: ["valor"], message: "Percentual entre −99,99% e +1000% (e diferente de zero)." });
  }
  if (d.tipo === "VALOR" && (d.valor === 0 || Math.abs(d.valor) > 1_000_000)) {
    ctx.addIssue({ code: "custom", path: ["valor"], message: "Informe um valor diferente de zero." });
  }
  if (d.tipo === "MARGEM" && (d.valor < 0 || d.valor > MARGEM_MAX)) {
    ctx.addIssue({ code: "custom", path: ["valor"], message: "A margem sobre a venda fica entre 0% e 99,99%." });
  }
  if (d.tipo === "DEFINIR" && (d.valor < 0 || d.valor > 10_000_000)) {
    ctx.addIssue({ code: "custom", path: ["valor"], message: "O preço não pode ser negativo. Informe zero ou mais." });
  }
});
export type DadosReajuste = z.infer<typeof reajusteSchema>;

/** "10% acima", "R$ 5,00 abaixo", "R$ 49,90 para todos" */
export function textoDoReajuste(tipo: TipoReajuste, valor: number): string {
  const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  if (tipo === "DEFINIR") return `${brl(valor)} para todos`;
  if (tipo === "INDIVIDUAL") return "Preços digitados por produto";
  if (tipo === "MARGEM") return `Margem de ${valor.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}% sobre a venda`;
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
