/**
 * AS FONTES do montador de relatórios (lib/relatorios/montador.ts): o que cada tipo de registro tem para agrupar, filtrar
 * e somar. Regras puras; a busca fica em fontes-server.ts. Os números são os mesmos dos relatórios que já existem: a
 * venda é a receita da DRE, a compra é a nota lançada, a parcela é a da Relação de contas e o caixa é o Extrato.
 */
import type { Campo, Receita, Registro } from "@/lib/relatorios/montador";

export const FONTES = ["vendas", "itens-venda", "compras", "itens-compra", "lancamentos", "caixa"] as const;
export type Fonte = (typeof FONTES)[number];
export const ehFonte = (v: string | null | undefined): v is Fonte => (FONTES as readonly string[]).includes(v ?? "");

/** "Filtrar período por": a data que coloca o registro no período (só nas parcelas) */
export const BASES = ["vencimento", "competencia", "baixa"] as const;
export type Base = (typeof BASES)[number];

const texto = (id: string, titulo: string, o: { vazio?: string; filtro?: boolean; largura?: number } = {}): Campo => ({ id, titulo, papel: "grupo", tipo: "texto", ...o });
const data = (id: string, titulo: string, vazio?: string): Campo => ({ id, titulo, papel: "grupo", tipo: "data", ...(vazio && { vazio }) });
const mes = (id: string, titulo: string, de: string): Campo => ({ id, titulo, papel: "grupo", tipo: "mes", de });
const soma = (id: string, titulo: string, ajuda?: string, par?: string): Campo => ({ id, titulo, papel: "medida", tipo: "valor", conta: { soma: id }, ...(ajuda && { ajuda }), ...(par && { par }) });

const DA_VENDA: Campo[] = [
  data("dia", "Data"), mes("mes", "Mês", "dia"),
  texto("venda", "Venda", { largura: 24 }),
  texto("nota", "Nota fiscal", { vazio: "Sem nota", largura: 12 }),
  texto("notaSituacao", "Situação da nota", { vazio: "Sem nota", filtro: true, largura: 16 }),
  texto("cliente", "Cliente", { filtro: true, largura: 26 }),
  texto("cidade", "Cidade", { vazio: "Sem cidade", filtro: true, largura: 16 }),
  texto("vendedor", "Vendedor", { vazio: "Sem vendedor", filtro: true, largura: 18 }),
  texto("negociacao", "Tipo de negociação", { filtro: true, largura: 16 }),
  texto("situacao", "Situação", { filtro: true, largura: 12 }),
];
const AJUDA_ATRASO = "Média de dias das parcelas vencidas em aberto, até hoje.";
const SITUACAO: Campo[] = [
  soma("recebido", "Baixado", "O que entrou: as baixas, com juros e multa, menos desconto e tarifa."),
  soma("aberto", "Em aberto"), soma("vencer", "A vencer"), soma("vencido", "Vencido"), soma("perda", "Perda"),
];

export const CAMPOS: Record<Fonte, Campo[]> = {
  vendas: [
    ...DA_VENDA,
    { id: "vendas", titulo: "Vendas", papel: "medida", tipo: "numero", conta: { soma: "" } },
    { id: "clientes", titulo: "Clientes", papel: "medida", tipo: "numero", conta: { distintos: "cliente" } },
    soma("bruto", "Valor bruto"), soma("desconto", "Desconto"), soma("liquido", "Valor líquido"),
    { id: "percentual", titulo: "% do total", papel: "medida", tipo: "percentual", conta: { parte: "liquido" } },
    { id: "ticket", titulo: "Valor médio", papel: "medida", tipo: "valor", conta: { razao: ["liquido", ""] }, ajuda: "Valor líquido dividido pela quantidade de vendas." },
    ...SITUACAO,
    { id: "atraso", titulo: "Média de dias em atraso", papel: "medida", tipo: "numero", conta: { razao: ["diasAtraso", "parcelasAtraso"] }, ajuda: AJUDA_ATRASO },
  ],
  "itens-venda": [
    ...DA_VENDA,
    texto("tipo", "Tipo de item", { filtro: true, largura: 10 }),
    texto("item", "Serviço ou produto", { filtro: true, largura: 30 }),
    { id: "vendas", titulo: "Vendas", papel: "medida", tipo: "numero", conta: { distintos: "venda" } },
    { id: "quantidade", titulo: "Quantidade", papel: "medida", tipo: "numero", conta: { soma: "quantidade" } },
    { id: "unitario", titulo: "Valor unitário", papel: "medida", tipo: "valor", conta: { razao: ["bruto", "quantidade"] }, ajuda: "Valor bruto dividido pela quantidade." },
    soma("bruto", "Valor bruto"), soma("desconto", "Desconto"), soma("liquido", "Valor líquido"),
    { id: "percentual", titulo: "% do total", papel: "medida", tipo: "percentual", conta: { parte: "liquido" } },
    { id: "custoMedio", titulo: "Custo médio", papel: "medida", tipo: "valor", conta: { razao: ["custo", "comCusto"] }, ajuda: "O custo médio do estoque quando o produto saiu ou, sem saída, no dia da venda. Produto sem entrada com custo fica em branco." },
    soma("custo", "Custo total", "Quantidade vezes o custo médio da saída."),
    ...SITUACAO,
  ],
  compras: [
    data("dia", "Data"), mes("mes", "Mês", "dia"),
    texto("nota", "Nota ou pedido", { largura: 15 }),
    texto("fornecedor", "Fornecedor", { filtro: true, largura: 28 }),
    texto("categoria", "Categoria", { vazio: "Sem categoria", filtro: true, largura: 24 }),
    { id: "notas", titulo: "Compras", papel: "medida", tipo: "numero", conta: { soma: "" } },
    soma("liquido", "Valor"),
    { id: "percentual", titulo: "% do total", papel: "medida", tipo: "percentual", conta: { parte: "liquido" } },
    { id: "ticket", titulo: "Valor médio", papel: "medida", tipo: "valor", conta: { razao: ["liquido", ""] }, ajuda: "Valor das compras dividido pela quantidade de compras." },
  ],
  "itens-compra": [
    data("dia", "Data"), mes("mes", "Mês", "dia"),
    texto("nota", "Nota ou pedido", { largura: 15 }),
    texto("fornecedor", "Fornecedor", { filtro: true, largura: 28 }),
    texto("categoria", "Categoria", { vazio: "Sem categoria", filtro: true, largura: 24 }),
    texto("item", "Produto", { filtro: true, largura: 32 }),
    texto("unidade", "Unidade", { largura: 8 }),
    { id: "notas", titulo: "Compras", papel: "medida", tipo: "numero", conta: { distintos: "nota" } },
    { id: "quantidade", titulo: "Quantidade", papel: "medida", tipo: "numero", conta: { soma: "quantidade" } },
    { id: "unitario", titulo: "Valor unitário", papel: "medida", tipo: "valor", conta: { razao: ["bruto", "quantidade"] }, ajuda: "Valor bruto dividido pela quantidade." },
    soma("bruto", "Valor bruto"), soma("desconto", "Desconto"), soma("acrescimo", "Frete e outros", "O que a compra soma além dos produtos: frete, impostos e outras despesas."),
    soma("liquido", "Valor líquido"),
    { id: "percentual", titulo: "% do total", papel: "medida", tipo: "percentual", conta: { parte: "liquido" } },
  ],
  lancamentos: [
    data("dia", "Data", "Sem data"), mes("mes", "Mês", "dia"),
    data("vencimento", "Vencimento", "Sem vencimento"),
    texto("lado", "A pagar ou a receber", { filtro: true, largura: 12 }),
    texto("descricao", "Descrição", { largura: 32 }),
    texto("pessoa", "Cliente ou fornecedor", { vazio: "Sem nome", filtro: true, largura: 28 }),
    texto("origem", "Origem do lançamento", { filtro: true, largura: 18 }),
    texto("categoria", "Categoria", { vazio: "Sem categoria", filtro: true, largura: 26 }),
    texto("centro", "Centro de custo", { vazio: "Sem centro de custo", filtro: true, largura: 24 }),
    texto("conta", "Conta", { vazio: "Sem conta informada", filtro: true, largura: 20 }),
    { id: "lancamentos", titulo: "Lançamentos", papel: "medida", tipo: "numero", conta: { distintos: "lancamento" } },
    soma("aberto", "Em aberto"), soma("vencer", "A vencer"), soma("venceHoje", "Vence hoje"), soma("vencido", "Vencido"),
    soma("baixado", "Baixado", "O que foi pago ou recebido, com juros e multa, menos desconto e tarifa."), soma("perda", "Perda"),
    soma("total", "Total", "Em aberto, baixado e perda."),
    soma("receitas", "Receitas", undefined, "despesas"), soma("despesas", "Despesas"),
    { id: "resultado", titulo: "Saldo", papel: "medida", tipo: "valor", conta: { soma: "total" }, ajuda: "Receitas menos despesas." },
  ],
  caixa: [
    data("dia", "Data"), mes("mes", "Mês", "dia"),
    texto("situacao", "Situação", { filtro: true, largura: 12 }),
    texto("tipo", "Tipo", { filtro: true, largura: 12 }),
    texto("descricao", "Descrição", { largura: 34 }),
    texto("pessoa", "Cliente ou fornecedor", { vazio: "Sem nome", filtro: true, largura: 26 }),
    texto("categoria", "Categoria", { vazio: "Sem categoria", filtro: true, largura: 24 }),
    texto("centro", "Centro de custo", { vazio: "Sem centro de custo", filtro: true, largura: 20 }),
    texto("conta", "Conta", { vazio: "Sem conta informada", filtro: true, largura: 18 }),
    { id: "lancamentos", titulo: "Lançamentos", papel: "medida", tipo: "numero", conta: { distintos: "lancamento" } },
    soma("entradas", "Entradas", undefined, "saidas"), soma("saidas", "Saídas"), soma("valor", "Valor"),
    { id: "saldo", titulo: "Saldo", papel: "medida", tipo: "valor", conta: { doRegistro: "saldo" }, ajuda: "O saldo das contas depois do lançamento. O vencido em aberto não muda o saldo." },
  ],
};
/**
 * O caixa sem agrupar por categoria nem centro: as partes do rateio voltam a ser um lançamento só, com os nomes juntos
 * ("Material, Escritório"), como no Extrato. Com uma pílula marcada, a linha soma só a parte que passou.
 */
export function juntarCaixa(registros: readonly Registro[], receita: Pick<Receita, "linhas" | "colunaPor">): Registro[] {
  if ([...receita.linhas, receita.colunaPor].some((c) => c === "categoria" || c === "centro")) return [...registros];
  const juntos = new Map<string, Registro>();
  const nomes = (a: unknown, b: unknown) => [...new Set([a, b].flatMap((x) => (x ? String(x).split(", ") : [])))].join(", ") || null;
  for (const r of registros) {
    const id = r.ids?.lancamento ?? r.chave, ja = juntos.get(id);
    if (!ja) { juntos.set(id, r); continue; }
    const soma = (k: string) => (Math.round(Number(ja.v[k] ?? 0) * 100) + Math.round(Number(r.v[k] ?? 0) * 100)) / 100;
    juntos.set(id, { ...ja, v: { ...ja.v, categoria: nomes(ja.v.categoria, r.v.categoria), centro: nomes(ja.v.centro, r.v.centro), entradas: soma("entradas"), saidas: soma("saidas"), valor: soma("valor") } });
  }
  return [...juntos.values()];
}
/** Os campos com o custo de compra: só para quem vê custo */
export const CAMPOS_DE_CUSTO = ["custoMedio", "custo"];
export const camposDaFonte = (fonte: Fonte, comCusto: boolean): Campo[] => (comCusto ? CAMPOS[fonte] : CAMPOS[fonte].filter((c) => !CAMPOS_DE_CUSTO.includes(c.id)));
