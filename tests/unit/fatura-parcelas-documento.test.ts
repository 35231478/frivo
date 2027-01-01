/**
 * O documento da fatura parcelada, do jeito que o cliente abre no link: cada parcela com a data e o valor. Antes saía só
 * "Vencimento 31/01/2027" com o total inteiro, e a venda em 3 vezes parecia vencer toda no primeiro dia.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const banco = vi.hoisted(() => ({ contas: [] as { valor: number; dataVencimento: Date | null }[], onde: null as any, medicao: null as any }));
vi.mock("@/lib/prisma", () => ({ prisma: {
  contaReceber: { findMany: vi.fn(async (a: any) => { banco.onde = a.where; return banco.contas; }) },
  medicao: { findUnique: vi.fn(async () => banco.medicao) },
} }));
vi.mock("@/lib/publico/validade-server", () => ({ medicaoVencidaNoLink: async () => false, escritorioLogado: async () => false }));
vi.mock("@/lib/medicao-relatorios-server", () => ({ relatoriosDaMedicao: async () => null }));
vi.mock("@/lib/contratos/publico-server", () => ({ orgaoDaFatura: async () => null }));
vi.mock("@/components/medicao/relatorios-da-medicao", () => ({ RelatoriosDaMedicaoSecoes: () => null }));

const dia = (d: string) => new Date(`${d}T00:00:00.000Z`);
const TRES = [{ valor: 333.35, dataVencimento: dia("2027-01-31") }, { valor: 333.33, dataVencimento: dia("2027-02-28") }, { valor: 333.33, dataVencimento: dia("2027-03-31") }];
const medicao = {
  id: "m1", empresaId: "e1", tokenPublico: "t1", numero: "FAT-2", tipo: "AVULSA", status: "PC_RECEBIDO", avulsa: true, criadoEm: dia("2027-01-01"), dataVencimento: dia("2027-01-31"),
  valorTotal: 1000.01, descontoValor: 0, descontoPercent: 0, valorLiquido: 1000.01, valorRetencoes: 0, contratoId: null,
  itens: [{ descricao: "Instalação de split", quantidade: 1, valorUnitario: 1000.01, valorTotal: 1000.01, tipo: "SERVICO" }],
  empresa: { nome: "Polar Clima", cnpj: "11222333000181" }, cliente: { nome: "Café Aurora", cpfCnpj: null },
};
/** A página de impressão do link, inteira, em texto */
async function documento() {
  const { default: Pagina } = await import("@/app/(publico)/medicao/[token]/imprimir/page");
  const html = renderToStaticMarkup(createElement("div", null, await Pagina({ params: Promise.resolve({ token: "t1" }) })));
  return { html, texto: html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ") };
}
beforeEach(() => { banco.contas = TRES; banco.medicao = medicao; });

describe("fatura parcelada no documento do cliente", () => {
  it("cada parcela com a data e o valor, e a soma é o total", async () => {
    const { texto, html } = await documento();
    expect(html.match(/data-parcela-fatura/g)).toHaveLength(3);
    expect(texto).toContain("1/3 31/01/2027 333,35");
    expect(texto).toContain("2/3 28/02/2027 333,33");
    expect(texto).toContain("3/3 31/03/2027 333,33");
    expect(texto).toContain("1º vencimento 31/01/2027");
    expect(texto).toMatch(/R\$\s1\.000,01/);
    expect(banco.onde).toMatchObject({ empresaId: "e1", excluidaEm: null, lancamento: { medicaoId: "m1" } });
  });
  it.each([
    ["à vista", [] as typeof TRES],
    ["soma diferente do total (parcela renegociada)", TRES.slice(0, 2)],
    ["parcela sem vencimento", [TRES[0], TRES[1], { valor: 333.33, dataVencimento: null }]],
  ])("%s: continua com o vencimento da fatura", async (_n, contas) => {
    banco.contas = contas as typeof TRES;
    const { texto, html } = await documento();
    expect(html).not.toContain("data-parcelas-fatura");
    expect(texto).toContain("Vencimento 31/01/2027");
  });
  it("com imposto retido, as parcelas somam o valor a pagar", async () => {
    const { parcelasDaFatura } = await import("@/lib/faturamento/parcelas-da-fatura");
    banco.contas = [{ valor: 475, dataVencimento: dia("2027-01-31") }, { valor: 475.01, dataVencimento: dia("2027-02-28") }];
    expect(await parcelasDaFatura({ ...medicao, valorRetencoes: 50 })).toEqual([
      { numero: 1, total: 2, vencimento: "31/01/2027", valor: 475 }, { numero: 2, total: 2, vencimento: "28/02/2027", valor: 475.01 },
    ]);
  });
});
