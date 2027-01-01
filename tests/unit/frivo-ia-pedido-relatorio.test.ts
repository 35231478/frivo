/** Frivo IA: o relatório pedido por escrito (lib/ia/pedido-relatorio). A frase certa acha o relatório, o período e o filtro. */
import { describe, expect, it } from "vitest";
import { relatoriosVisiveis } from "@/lib/financeiro/relatorios";
import { corpoPedidoRelatorio, hrefSalvarPedido, nomeDoPedido, relatoriosDoPedido } from "@/lib/ia/pedido-relatorio";

const agora = new Date("2026-12-23T15:00:00Z");
const grupos = relatoriosVisiveis(2026, { role: "ADMIN", permissoes: {} } as never, () => true);
const achar = (p: string) => relatoriosDoPedido(p, grupos, agora);

describe("relatório pedido por escrito", () => {
  it.each([
    ["DRE do ano passado", "dre", { ano: "2025" }],
    ["lucro de novembro", "dre", { ano: "2026" }],
    ["dre por centro de custo de novembro", "dre-centro-custo", { mes: "2026-11" }],
    ["fluxo de caixa do mês que vem", "fluxo-diario", { mes: "2027-01" }],
    ["fluxo de caixa mensal de 2025", "fluxo-mensal", { ano: "2025" }],
    ["quem está devendo", "inadimplentes", {}],
    ["contas a pagar por fornecedor em novembro", "posicao-contas", { mes: "2026-11", lado: "pagar" }],
    ["relação de contas a receber de outubro", "relacao-contas", { mes: "2026-10", lados: "receber" }],
    ["baixas de pagamentos da semana passada", "baixas", { de: "2026-12-14", ate: "2026-12-20", lado: "pagar" }],
    ["onde gastei nos últimos 3 meses", "analise-categorias", { de: "2026-10-01", ate: "2026-12-31" }],
    ["despesas por categoria mês a mês do primeiro semestre", "categorias-mensal", { de: "2026-01-01", ate: "2026-06-30", tipo: "despesas" }],
    ["clientes sem comprar", "vendas-clientes", { visao: "sem-comprar" }],
    ["vendas por vendedor do terceiro trimestre", "vendas-vendedores", { de: "2026-07-01", ate: "2026-09-30" }],
    ["impostos retidos de novembro", "retencoes", { ano: "2026", mes: "11" }],
    ["margem por cliente em 2025", "margem", { de: "2025-01-01", ate: "2025-12-31" }],
    ["giro do estoque", "giro-abc", {}],
    ["situação dos orçamentos", "situacao-orcamentos", {}],
    ["cumprimento de prazo das OS deste mês", "cumprimento-prazos", { mes: "2026-12" }],
  ])("%s", (frase, id, params) => {
    const [o] = achar(frase);
    expect(o?.id).toBe(id);
    const q = Object.fromEntries(new URLSearchParams(o.href.split("?")[1] ?? ""));
    expect(q).toMatchObject(params);
  });

  it.each([
    // 01/01/2027, 00:10 em Brasília: o trimestre dito sem o ano é o que acabou de fechar
    ["2027-01-01T03:10:00Z", "vendas por vendedor do quarto trimestre", { de: "2026-10-01", ate: "2026-12-31" }],
    ["2027-01-01T03:10:00Z", "DRE do segundo semestre", { ano: "2026" }],
    ["2027-01-01T03:10:00Z", "vendas por vendedor do primeiro trimestre", { de: "2027-01-01", ate: "2027-03-31" }],
    // Com o ano dito, vale o ano dito
    ["2027-01-01T03:10:00Z", "vendas por vendedor do quarto trimestre de 2027", { de: "2027-10-01", ate: "2027-12-31" }],
    ["2027-01-01T03:10:00Z", "vendas por vendedor do quarto trimestre deste ano", { de: "2027-10-01", ate: "2027-12-31" }],
    ["2027-01-01T03:10:00Z", "vendas por vendedor do quarto trimestre do ano passado", { de: "2026-10-01", ate: "2026-12-31" }],
    // 31/12/2026, 23:50, e o que está mais perto à frente
    ["2027-01-01T02:50:00Z", "vendas por vendedor do quarto trimestre", { de: "2026-10-01", ate: "2026-12-31" }],
    ["2027-03-20T15:00:00Z", "vendas por vendedor do segundo trimestre", { de: "2027-04-01", ate: "2027-06-30" }],
  ])("na virada do ano, %s: %s", (quando, frase, params) => {
    const [o] = relatoriosDoPedido(frase, grupos, new Date(quando));
    expect(Object.fromEntries(new URLSearchParams(o.href.split("?")[1] ?? ""))).toMatchObject(params);
  });

  it("sem período na frase, vale o período padrão do relatório", () => {
    const [o] = achar("análise por categorias");
    expect(o.periodo).toBeUndefined();
    expect(o.href).not.toMatch(/mes=|de=/);
  });

  it("frase que não descreve relatório não acha nada (é aí que o modelo entra)", () => expect(achar("bom dia, tudo certo")).toEqual([]));

  it("só acha relatório que a pessoa abre", () => {
    const soEstoque = grupos.filter((g) => g.id === "estoque");
    expect(relatoriosDoPedido("dre de 2026", soEstoque, agora)).toEqual([]);
  });

  it("salvar leva o nome e o período escolhido para a barra de personalizar", () => {
    const [o] = achar("compras de novembro");
    expect(nomeDoPedido(o)).toBe(`${o.nome}, novembro de 2026`);
    const q = new URLSearchParams(hrefSalvarPedido(o, nomeDoPedido(o)).split("?")[1]);
    expect(Object.fromEntries(q)).toMatchObject({ mes: "2026-11", personalizar: "novo", prel: "compras-categorias", patual: "0" });
  });

  it("limita o tamanho do pedido e recusa campo a mais", () => {
    expect(corpoPedidoRelatorio.safeParse({ pedido: "x".repeat(201) }).success).toBe(false);
    expect(corpoPedidoRelatorio.safeParse({ pedido: "dre", empresaId: "outra" }).success).toBe(false);
  });
});
