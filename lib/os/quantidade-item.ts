import { formatarQtd } from "@/lib/estoque/regras";
import { textoQuantidade, usoDoProduto, type ProdutoComUso } from "@/lib/estoque/unidade-uso";
import { quantidadeDaLinha } from "@/lib/orcamentos/calculo";

/**
 * O que a pessoa precisa saber da quantidade digitada no item da OS (null = nada): o item guarda até 2 casas, e o
 * produto usado em outra unidade mostra a conta ("5,04 m · 0,62 kg").
 */
export function avisoQuantidadeDoItem(quantidade: number, produto: ProdutoComUso | null | undefined): string | null {
  if (!(quantidade > 0)) return null;
  const guardada = quantidadeDaLinha(quantidade);
  const un = produto?.unidade || (produto ? "un" : "");
  const emUso = produto && usoDoProduto(produto) ? textoQuantidade(guardada, produto) : null;
  if (Math.abs(guardada - quantidade) > 1e-9) return `Fica ${emUso ?? `${formatarQtd(guardada)} ${un}`.trim()}: a quantidade vai até 2 casas.`;
  return emUso;
}
