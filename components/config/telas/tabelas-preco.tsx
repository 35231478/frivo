import { TabelasPrecoTela } from "@/components/cadastros/telas/tabelas-preco";

/** Tabelas de preços, no padrão do Conta Azul: a lista em página inteira (faixas por situação, Ações na linha e em lote). */
export function TelaTabelasPreco() {
  return <div data-tela-cadastro-lista><TabelasPrecoTela /></div>;
}
