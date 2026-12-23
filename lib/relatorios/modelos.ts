/**
 * OS RELATÓRIOS PRONTOS do montador (lib/relatorios/montador.ts): cada um é uma fonte e uma receita. Vêm das diferenças
 * com o Conta Azul (linhas 155 a 178). O catálogo (lib/financeiro/relatorios.ts), o Agendador e o Exportar leem daqui.
 */
import type { Receita } from "@/lib/relatorios/montador";
import { BASES, type Base, type Fonte } from "@/lib/relatorios/fontes";

export const URL_MONTADO = "/financeiro/relatorios/consulta";
export const API_MONTADO = "/api/financeiro/relatorios/consulta";

export interface ModeloRelatorio {
  id: string;
  nome: string;
  /** O grupo do catálogo */
  grupo: string;
  /** A linha do catálogo e da tela (menos de 110 caracteres) */
  sub: string;
  /** A ⓘ do título */
  ajuda?: string;
  fonte: Fonte;
  /** O período sem nada no endereço */
  periodo: "ano" | "mes";
  /** O rótulo da barra de período */
  rotuloPeriodo?: string;
  /** Só os registros com estes valores (o campo não vira pílula) */
  fixos?: Record<string, string[]>;
  /** Os jeitos de agrupar que a tela oferece; o primeiro é o padrão da receita */
  agrupamentos?: { id: string; nome: string; linhas: string[] }[];
  receita: Receita;
  /** O ponto de partida do relatório que a empresa monta: não aparece na lista da página Relatórios */
  livre?: true;
}

const receita = (r: Partial<Receita> & Pick<Receita, "colunas">): Receita => ({
  linhas: [], colunaPor: null, detalhe: false, totais: true, grafico: null, ordem: null, ...r,
});
const AJUDA_VENDAS = "As mesmas vendas da receita na DRE, pela competência e com o valor da nota antes das retenções.";
const AJUDA_ITENS = "Os itens da fatura; sem fatura, os do orçamento ou do contrato. O valor da venda se reparte pelos itens na proporção de cada um.";
const AJUDA_LANCAMENTOS = "O que é a pagar aparece negativo. A conta com rateio se divide entre as categorias e os centros de custo.";
const DA_PARCELA = ["aberto", "vencer", "vencido", "baixado", "perda", "total"];

export const MODELOS: readonly ModeloRelatorio[] = [
  {
    id: "vencimento-grafico", nome: "Receitas e despesas por vencimento", grupo: "Análise financeira", fonte: "lancamentos", periodo: "mes",
    sub: "O total a receber e a pagar em cada dia de vencimento, com o gráfico.", ajuda: AJUDA_LANCAMENTOS,
    receita: receita({ linhas: ["dia"], colunas: ["receitas", "despesas", "resultado"], grafico: "barras" }),
    agrupamentos: [{ id: "dia", nome: "Por dia", linhas: ["dia"] }, { id: "mes", nome: "Por mês", linhas: ["mes"] }],
  },
  {
    id: "categorias-situacao", nome: "Situação financeira por categoria", grupo: "Análise financeira", fonte: "lancamentos", periodo: "mes",
    sub: "Cada categoria com o que está em aberto, vencido e baixado, aberta por centro de custo.", ajuda: AJUDA_LANCAMENTOS,
    receita: receita({ linhas: ["categoria", "centro"], colunas: DA_PARCELA }),
    agrupamentos: [{ id: "centro", nome: "Categoria e centro de custo", linhas: ["categoria", "centro"] }, { id: "categoria", nome: "Só categoria", linhas: ["categoria"] }],
  },
  {
    id: "centros-situacao", nome: "Situação financeira por centro de custo", grupo: "Análise financeira", fonte: "lancamentos", periodo: "mes",
    sub: "Cada centro de custo com o que está em aberto, vencido e baixado, aberto por categoria.", ajuda: AJUDA_LANCAMENTOS,
    receita: receita({ linhas: ["centro", "categoria"], colunas: DA_PARCELA }),
    agrupamentos: [{ id: "categoria", nome: "Centro de custo e categoria", linhas: ["centro", "categoria"] }, { id: "centro", nome: "Só centro de custo", linhas: ["centro"] }],
  },
  {
    id: "vendedores-situacao", nome: "Situação financeira por vendedor", grupo: "Análise financeira", fonte: "vendas", periodo: "ano",
    sub: "O que cada vendedor vendeu e quanto está a vencer, vencido, baixado e perdido.", ajuda: AJUDA_VENDAS,
    receita: receita({ linhas: ["vendedor"], colunas: ["vendas", "liquido", "percentual", "vencer", "vencido", "recebido", "perda", "atraso"], ordem: { campo: "liquido", dir: "desc" } }),
    agrupamentos: [{ id: "vendedor", nome: "Vendedor", linhas: ["vendedor"] }, { id: "cliente", nome: "Vendedor e cliente", linhas: ["vendedor", "cliente"] }],
  },
  {
    id: "relacao-lancamentos", nome: "Relação de lançamentos no caixa", grupo: "Análise financeira", fonte: "caixa", periodo: "mes",
    sub: "Cada lançamento do período em todas as contas, com a situação, o valor e o saldo.", rotuloPeriodo: "Data",
    receita: receita({ colunas: ["dia", "situacao", "descricao", "pessoa", "categoria", "conta", "entradas", "saidas", "saldo"] }),
  },
  {
    id: "servicos-detalhe", nome: "Relação detalhada de serviços prestados", grupo: "Vendas", fonte: "itens-venda", periodo: "ano",
    sub: "Cada serviço vendido, com a venda, a nota, o cliente, a cidade, o vendedor e os valores.", ajuda: AJUDA_ITENS, fixos: { tipo: ["Serviço"] },
    receita: receita({ colunas: ["dia", "venda", "nota", "notaSituacao", "cliente", "item", "quantidade", "bruto", "desconto", "liquido", "cidade", "vendedor"], ordem: { campo: "dia", dir: "asc" } }),
  },
  {
    id: "produtos-detalhe", nome: "Relação detalhada de produtos vendidos", grupo: "Vendas", fonte: "itens-venda", periodo: "ano",
    sub: "Cada produto vendido, com a venda, a nota, o cliente, a quantidade e os valores.", ajuda: AJUDA_ITENS, fixos: { tipo: ["Produto"] },
    receita: receita({ colunas: ["dia", "venda", "nota", "notaSituacao", "cliente", "item", "quantidade", "unitario", "bruto", "desconto", "liquido"], ordem: { campo: "dia", dir: "asc" } }),
  },
  {
    id: "cmv", nome: "Custo da mercadoria vendida (CMV)", grupo: "Vendas", fonte: "itens-venda", periodo: "ano",
    sub: "Cada produto vendido com a quantidade, o custo médio, o custo total e o valor de venda.", ajuda: AJUDA_ITENS, fixos: { tipo: ["Produto"] },
    receita: receita({ linhas: ["item"], colunas: ["quantidade", "custoMedio", "unitario", "custo", "bruto"], ordem: { campo: "bruto", dir: "desc" } }),
  },
  {
    id: "vendas-mes", nome: "Total de vendas por mês", grupo: "Vendas", fonte: "vendas", periodo: "ano",
    sub: "As vendas somadas mês a mês, com o gráfico.", ajuda: AJUDA_VENDAS,
    receita: receita({ linhas: ["mes"], colunas: ["liquido", "vendas", "ticket", "bruto", "desconto"], grafico: "barras" }),
  },
  {
    id: "cliente-servico", nome: "Situação financeira por cliente e serviço", grupo: "Vendas", fonte: "itens-venda", periodo: "ano",
    sub: "Cada cliente aberto por serviço ou produto, com o que foi baixado, está a vencer ou vencido.", ajuda: AJUDA_ITENS,
    receita: receita({ linhas: ["cliente", "item"], colunas: ["liquido", "recebido", "vencer", "vencido", "perda"] }),
  },
  {
    id: "produtos-vendedor", nome: "Produtos por vendedor", grupo: "Vendas", fonte: "itens-venda", periodo: "ano",
    sub: "Os produtos que cada vendedor vendeu, também por cliente.", ajuda: AJUDA_ITENS, fixos: { tipo: ["Produto"] },
    receita: receita({ linhas: ["vendedor", "item"], colunas: ["quantidade", "unitario", "bruto", "desconto", "liquido", "percentual"] }),
    agrupamentos: [{ id: "vendedor", nome: "Vendedor", linhas: ["vendedor", "item"] }, { id: "cliente", nome: "Vendedor e cliente", linhas: ["vendedor", "cliente", "item"] }],
  },
  {
    id: "compras-fornecedor", nome: "Compras por fornecedor", grupo: "Compras", fonte: "compras", periodo: "ano",
    sub: "Cada mês aberto por fornecedor, com as notas e o valor comprado.", rotuloPeriodo: "Emissão",
    receita: receita({ linhas: ["mes", "fornecedor"], colunas: ["notas", "liquido", "percentual", "ticket"], grafico: "barras" }),
    agrupamentos: [{ id: "mes", nome: "Mês e fornecedor", linhas: ["mes", "fornecedor"] }, { id: "fornecedor", nome: "Fornecedor e mês", linhas: ["fornecedor", "mes"] }],
  },
];

const LISTA_LANCAMENTOS = ["dia", "descricao", "pessoa", "categoria", "centro", "aberto", "baixado", "total"];
/**
 * Os pontos de partida do relatório personalizado, um por tipo de registro. A empresa escolhe as linhas, as colunas, os
 * totais e o gráfico (components/relatorios/editor-relatorio.tsx) e salva com um nome.
 */
export const LIVRES: readonly ModeloRelatorio[] = [
  {
    id: "livre-vendas", nome: "Relatório de vendas", grupo: "Vendas", fonte: "vendas", periodo: "ano", livre: true,
    sub: "Cada venda com o cliente, o vendedor, a nota fiscal, a negociação e a situação.", ajuda: AJUDA_VENDAS,
    receita: receita({ colunas: ["dia", "venda", "cliente", "vendedor", "nota", "situacao", "bruto", "desconto", "liquido"] }),
  },
  {
    id: "livre-itens-venda", nome: "Relatório de serviços e produtos vendidos", grupo: "Vendas", fonte: "itens-venda", periodo: "ano", livre: true,
    sub: "Cada serviço ou produto vendido, com a quantidade e os valores.", ajuda: AJUDA_ITENS,
    receita: receita({ colunas: ["dia", "venda", "cliente", "tipo", "item", "quantidade", "unitario", "liquido"] }),
  },
  {
    id: "livre-lancamentos", nome: "Relatório de contas a pagar e a receber", grupo: "Análise financeira", fonte: "lancamentos", periodo: "mes", livre: true,
    sub: "Cada conta com a categoria, o centro de custo e o que está em aberto, vencido e baixado.", ajuda: AJUDA_LANCAMENTOS,
    receita: receita({ colunas: LISTA_LANCAMENTOS }),
  },
  {
    id: "livre-caixa", nome: "Relatório de lançamentos no caixa", grupo: "Fluxo de caixa", fonte: "caixa", periodo: "mes", livre: true,
    sub: "Cada entrada e saída das contas, com a categoria, o centro de custo e o saldo.", rotuloPeriodo: "Data",
    receita: receita({ colunas: ["dia", "descricao", "pessoa", "categoria", "conta", "entradas", "saidas"] }),
  },
  {
    id: "livre-compras", nome: "Relatório de compras", grupo: "Compras", fonte: "compras", periodo: "ano", livre: true,
    sub: "Cada nota de compra com o fornecedor, a categoria e o valor.", rotuloPeriodo: "Emissão",
    receita: receita({ colunas: ["dia", "nota", "fornecedor", "categoria", "liquido"] }),
  },
  {
    id: "livre-itens-compra", nome: "Relatório de produtos comprados", grupo: "Compras", fonte: "itens-compra", periodo: "ano", livre: true,
    sub: "Cada produto das notas de compra, com a quantidade, o valor unitário e o desconto.", rotuloPeriodo: "Emissão",
    receita: receita({ colunas: ["dia", "nota", "fornecedor", "item", "quantidade", "unitario", "desconto", "liquido"] }),
  },
];

const POR_ID = new Map([...MODELOS, ...LIVRES].map((m) => [m.id, m]));
export const modeloPorId = (id: string | null | undefined): ModeloRelatorio | null => POR_ID.get(id ?? "") ?? null;
export const hrefModelo = (id: string) => `${URL_MONTADO}?modelo=${id}`;
export const baseDaUrl = (v: string | null | undefined, padrao: Base = "vencimento"): Base => ((BASES as readonly string[]).includes(v ?? "") ? (v as Base) : padrao);
export const ROTULO_BASE: Record<Base, string> = { vencimento: "Vencimento", competencia: "Competência", baixa: "Baixa" };
