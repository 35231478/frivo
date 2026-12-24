/**
 * O "Editar" dos relatórios que não são do montador (diferenças do Conta Azul, linha 181): abre os mesmos registros na
 * tela em que se escolhem as linhas, as colunas, os totais e o gráfico. Só entra aqui o relatório cujos números são os
 * da fonte do montador. Nos outros, o Editar abre a barra na própria tela (components/relatorios/edicao-no-lugar).
 */
import { URL_MONTADO } from "@/lib/relatorios/modelos";

interface Destino { modelo: string; params: Record<string, string>; /** O período de quem abre o relatório sem escolher */ periodo?: string }

const SITUACAO = "vendas,liquido,percentual,ticket,recebido,aberto,vencido";
const ITENS = "quantidade,vendas,liquido,recebido,aberto,vencido";
const MAIOR = { ordem: "liquido:desc" };
const DESTINOS: Readonly<Record<string, Destino>> = {
  "vendas-clientes": { modelo: "livre-vendas", params: { linhas: "cliente", colunas: SITUACAO, ...MAIOR } },
  "vendas-vendedores": { modelo: "livre-vendas", params: { linhas: "vendedor", colunas: SITUACAO, ...MAIOR } },
  "vendas-relacao": { modelo: "livre-vendas", params: {} },
  "servicos-prestados": { modelo: "livre-itens-venda", params: { linhas: "item", colunas: ITENS, f_tipo: "Servi%C3%A7o", ...MAIOR } },
  "produtos-vendidos": { modelo: "livre-itens-venda", params: { linhas: "item", colunas: ITENS, f_tipo: "Produto", ...MAIOR } },
  "compras-categorias": { modelo: "livre-compras", params: { linhas: "categoria", colunas: "liquido", coluna: "mes" } },
  "compras-notas": { modelo: "livre-compras", params: {} },
  "compras-produtos": { modelo: "livre-itens-compra", params: { linhas: "item", colunas: "quantidade,unitario,notas,liquido,percentual", ...MAIOR } },
  "compras-itens": { modelo: "livre-itens-compra", params: {} },
  baixas: { modelo: "livre-lancamentos", params: { base: "baixa", f_lado: "receber", colunas: "dia,descricao,pessoa,categoria,centro,conta,baixado" } },
  "baixas-pagar": { modelo: "livre-lancamentos", params: { base: "baixa", f_lado: "pagar", colunas: "dia,descricao,pessoa,categoria,centro,conta,baixado" } },
  "relacao-contas": { modelo: "livre-lancamentos", params: { linhas: "dia,descricao,pessoa", colunas: "aberto,vencer,venceHoje,vencido,baixado,perda" } },
  "posicao-contas": { modelo: "livre-lancamentos", params: { linhas: "pessoa", colunas: "lancamentos,vencido,vencer,aberto,baixado,perda" }, periodo: "todos" },
};

/** O endereço da edição, com o período aberto na tela; null: a edição é na própria tela */
export function hrefEditar(id: string, sp: { get(k: string): string | null }): string | null {
  const d = DESTINOS[id];
  if (!d) return null;
  const q = new URLSearchParams({ modelo: d.modelo, ...d.params });
  let temPeriodo = false;
  for (const k of ["mes", "de", "ate", "periodo", "ref"]) { const v = sp.get(k); if (v) { q.set(k, v); temPeriodo = true; } }
  if (!temPeriodo && d.periodo) q.set("periodo", d.periodo);
  q.set("editar", "1");
  return `${URL_MONTADO}?${q.toString()}`;
}
