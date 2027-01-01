/**
 * A unidade do item da compra e a do estoque. Sem NF, a quantidade do item entra no estoque como está: 1 rolo de um produto
 * em metro viraria 1 m, pelo preço do rolo. Só a NF converte (pelo fator). Puro.
 */
import { naUnidadeDoCadastro } from "@/lib/ia/fechar-os-unidade";

/** "un" e "peça", "m" e "metro" são a mesma unidade */
export const mesmaUnidade = (doItem: string, doProduto: string | null | undefined) => !doProduto?.trim() || naUnidadeDoCadastro(1, doItem, doProduto) === 1;

/** A orientação da linha do item; null quando as unidades são a mesma */
export const avisoUnidadeDoItem = (doItem: string, doProduto: unknown): string | null =>
  typeof doProduto !== "string" || !doItem.trim() || mesmaUnidade(doItem.trim(), doProduto) ? null
    : `Estoque em ${doProduto}: informe a quantidade e o preço em ${doProduto}, ou receba pela NF, que converte a unidade.`;
