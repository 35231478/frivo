/**
 * "Novo relatório personalizado" (diferenças do Conta Azul, linhas 180 e 182): os tipos que a pessoa escolhe. Cada um abre
 * a edição de uma fonte do montador; a DRE e a Visão de caixa abrem a própria tela, que tem as linhas configuráveis.
 */
import { LIVRES, URL_MONTADO } from "@/lib/relatorios/modelos";

export interface TipoPersonalizado {
  /** O id no catálogo: a permissão é a dele */
  id: string; nome: string; descricao: string; href: string;
  /** A IA sabe montar (só os do montador) */
  comIa: boolean;
}
export const URL_NOVO_PERSONALIZADO = "/financeiro/relatorios/novo";
export const TITULO_NOVO_PERSONALIZADO = "Novo relatório personalizado";

const NOME_DO_TIPO: Record<string, string> = {
  "livre-vendas": "Vendas", "livre-itens-venda": "Serviços e produtos vendidos", "livre-lancamentos": "Contas a pagar e a receber",
  "livre-caixa": "Fluxo de caixa", "livre-compras": "Compras", "livre-itens-compra": "Produtos comprados",
};
const ORDEM = ["livre-caixa", "livre-lancamentos", "livre-vendas", "livre-itens-venda", "livre-compras", "livre-itens-compra"];

export const TIPOS_PERSONALIZADO: readonly TipoPersonalizado[] = [
  { id: "dre", nome: "DRE", descricao: "O resultado pela competência, com os filtros e as linhas da empresa.", href: "/financeiro/relatorios/dre", comIa: false },
  { id: "visao-de-caixa", nome: "Visão de caixa", descricao: "O resultado pelo que entrou e saiu das contas, com os filtros e as linhas da empresa.", href: "/financeiro/relatorios/visao-de-caixa", comIa: false },
  ...ORDEM.map((id) => LIVRES.find((m) => m.id === id)!).map((m) => ({ id: m.id, nome: NOME_DO_TIPO[m.id], descricao: m.sub, href: `${URL_MONTADO}?modelo=${m.id}&editar=1`, comIa: true })),
];
