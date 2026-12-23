/**
 * Orçamento de ponta a ponta: a OS gerada do orçamento cobra o que o cliente aprovou.
 *
 * O "Gerar OS" copia os itens pelo preço de lista; o desconto de cada grupo e o ISS ficam no orçamento. Antes, o
 * "Faturar" da OS (e a medição, e o "Faturar o mês") somava os itens de lista: o orçamento aprovado de R$ 2.779,00
 * virava uma cobrança de R$ 3.045,00. Agora cada item que veio do orçamento sai pelo preço aprovado.
 */
import { describe, expect, it } from "vitest";
import { faturaDaOs, faturaDoOrcamento, precosAprovadosNaOs, type OrcamentoDaOs } from "@/lib/faturamento/fatura";
import { calcularOrcamento } from "@/lib/orcamentos/calculo";

// O orçamento do roteiro (Clima Norte → Condomínio Jardim das Palmeiras): 10% nos serviços, R$ 35 nos produtos
const ORC: OrcamentoDaOs = {
  servicos: [
    { id: "s1", descricao: "Instalação de split até 12.000 BTU", quantidade: 3, valorUnitario: 650, valorTotal: 1950 },
    { id: "s2", descricao: "Manutenção preventiva de split", quantidade: 2, valorUnitario: 180, valorTotal: 360 },
  ],
  produtos: [
    { descricao: "Suporte de condensadora 400 mm", quantidade: 3, valorUnitario: 85, valorTotal: 255, produtoId: "p1" },
    { descricao: "Tubo de cobre 1/4 pol", quantidade: 15, valorUnitario: 32, valorTotal: 480, produtoId: "p2" },
  ],
  descontoServicos: 10, tipoDescontoServicos: "PERCENTUAL", descontoProdutos: 35, tipoDescontoProdutos: "VALOR", issAliquota: 0,
};

// A OS como o "Gerar OS" cria: os mesmos itens, pelo preço de lista
const itensDaOs = () => [
  { descricao: "Instalação de split até 12.000 BTU", quantidade: 3, valorUnitario: 650, valorTotal: 1950, orcamentoServicoId: "s1", tipo: "SERVICO", produtoId: null },
  { descricao: "Manutenção preventiva de split", quantidade: 2, valorUnitario: 180, valorTotal: 360, orcamentoServicoId: "s2", tipo: "SERVICO", produtoId: null },
  { descricao: "Suporte de condensadora 400 mm", quantidade: 3, valorUnitario: 85, valorTotal: 255, orcamentoServicoId: null, tipo: "PRODUTO", produtoId: "p1" },
  { descricao: "Tubo de cobre 1/4 pol", quantidade: 15, valorUnitario: 32, valorTotal: 480, orcamentoServicoId: null, tipo: "PRODUTO", produtoId: "p2" },
];

/** Os itens com o preço aprovado aplicado (o que lib/faturamento-os entrega ao faturamento) */
function aprovados<T extends { valorTotal: unknown; valorUnitario: unknown }>(itens: T[], orc: OrcamentoDaOs | null) {
  const p = precosAprovadosNaOs(itens as never, orc);
  return itens.map((it, i) => (p[i] ? { ...it, ...p[i] } : it));
}

describe("precosAprovadosNaOs: a OS cobra o que o cliente aprovou", () => {
  it("tudo executado: a fatura da OS fecha no centavo com o orçamento (R$ 2.779,00, não R$ 3.045,00)", () => {
    const orcamento = faturaDoOrcamento({ id: "o1", ...ORC, despesas: [] });
    expect(orcamento.valorLiquido).toBe(2779);
    // Antes: a OS cobrava a lista
    expect(faturaDaOs("os1", itensDaOs(), []).valorLiquido).toBe(3045);
    const fatura = faturaDaOs("os1", aprovados(itensDaOs(), ORC), []);
    expect(fatura.valorLiquido).toBe(2779);
    expect(fatura.linhas.map((l) => l.valorTotal)).toEqual([1755, 324, 242.86, 457.14]);
    // Σ serviços = total dos serviços do orçamento; Σ produtos = total dos produtos
    const t = calcularOrcamento(ORC);
    expect(1755 + 324).toBe(t.totalServicos);
    expect(242.86 + 457.14).toBeCloseTo(t.totalProdutos, 2);
  });

  it("execução parcial: o desconto vai na proporção do que foi executado", () => {
    const itens = itensDaOs().filter((i) => i.descricao.startsWith("Instalação"));
    expect(faturaDaOs("os1", aprovados(itens, ORC), []).valorLiquido).toBe(1755);
  });

  it("ISS do orçamento: embutido nos serviços, como no documento do cliente", () => {
    const comIss: OrcamentoDaOs = { ...ORC, issAliquota: 5 };
    const t = calcularOrcamento(comIss);
    expect(faturaDaOs("os1", aprovados(itensDaOs(), comIss), []).valorLiquido).toBe(t.totalGeral);
    expect(faturaDoOrcamento({ id: "o1", ...comIss, despesas: [] }).valorLiquido).toBe(t.totalGeral);
  });

  it("item lançado só na OS e adicional \"Cobrar\" seguem pelo preço da OS", () => {
    const itens = [...itensDaOs(), { descricao: "Bomba de dreno", quantidade: 1, valorUnitario: 300, valorTotal: 300, orcamentoServicoId: null, tipo: "PRODUTO", produtoId: "p9" }];
    const f = faturaDaOs("os1", aprovados(itens, ORC), [{ descricao: "Visita extra", valor: 150 }]);
    expect(f.valorLiquido).toBe(2779 + 300 + 150);
  });

  it("orçamento sem desconto nem ISS, ou OS sem orçamento: nada muda", () => {
    const semDesconto: OrcamentoDaOs = { ...ORC, descontoServicos: 0, descontoProdutos: 0 };
    expect(precosAprovadosNaOs(itensDaOs(), semDesconto).every((p) => p === null)).toBe(true);
    expect(precosAprovadosNaOs(itensDaOs(), null).every((p) => p === null)).toBe(true);
  });

  it("unitário do item = total aprovado ÷ quantidade (a linha da nota fecha)", () => {
    const p = precosAprovadosNaOs(itensDaOs(), ORC);
    expect(p[0]).toEqual({ valorTotal: 1755, valorUnitario: 585 });
    expect(p[3]).toEqual({ valorTotal: 457.14, valorUnitario: 30.48 });
  });
});
