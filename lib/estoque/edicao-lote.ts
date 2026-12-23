import { z } from "zod";
import { custoEstoque, quantidadeEstoque } from "@/lib/estoque/movimentacao-manual";

/** EDIÇÃO EM LOTE na Situação de estoque (padrão Conta Azul): o Disponível e o Custo médio digitados na própria lista */
export const MAX_EDICAO = 200;

const item = z.object({
  produtoId: z.string().min(1).max(64),
  /** O disponível que estava na tela: se mudou depois disso, nada é gravado */
  visto: z.number().finite(),
  saldo: quantidadeEstoque.optional(),
  custo: custoEstoque.optional(),
}).strict().refine((i) => i.saldo !== undefined || i.custo !== undefined, "Nenhum valor mudou.");

export const edicaoLoteSchema = z.object({
  /** O filtro Local da tela; sem ele, o Disponível é o da empresa e a diferença entra no local padrão */
  localId: z.string().min(1).max(64).nullish(),
  itens: z.array(item).min(1, "Nenhum valor mudou.").max(MAX_EDICAO, `Até ${MAX_EDICAO} produtos por vez.`),
}).strict().refine((d) => new Set(d.itens.map((i) => i.produtoId)).size === d.itens.length, "O mesmo produto está repetido.");
export type EdicaoLote = z.infer<typeof edicaoLoteSchema>;
