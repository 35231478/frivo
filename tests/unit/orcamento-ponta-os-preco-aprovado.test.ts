/**
 * Orçamento de ponta a ponta: a OS gerada do orçamento cobra o que o cliente aprovou.
 *
 * O "Gerar OS" copia os itens pelo preço de lista; o desconto de cada grupo e o ISS ficam no orçamento. Antes, o
 * "Faturar" da OS (e a medição, e o "Faturar o mês") somava os itens de lista: o orçamento aprovado de R$ 2.779,00
 * virava uma cobrança de R$ 3.045,00. Agora cada item que veio do orçamento sai pelo preço aprovado.
 */
import { describe, expect, it } from "vitest";
import { faturaDaOs, faturaDoOrcamento, precosAprovadosNaOs, type OrcamentoDaOs } from "@/lib/faturamento/fatura";
import { calcularOrcamento, repartirNoMaior } from "@/lib/orcamentos/calculo";
import { baseRetencoes } from "@/lib/financeiro/retencoes";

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
    expect(fatura.linhas.map((l) => l.valorTotal)).toEqual([1755, 324, 242.82, 457.18]);
    // Σ serviços = total dos serviços do orçamento; Σ produtos = total dos produtos
    const t = calcularOrcamento(ORC);
    expect(1755 + 324).toBe(t.totalServicos);
    expect(242.82 + 457.18).toBeCloseTo(t.totalProdutos, 2);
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

  it("produto digitado com observação: a OS leva a observação no texto e segue pelo preço aprovado; a OS antiga, sem ela, também", () => {
    const orc: OrcamentoDaOs = { ...ORC, servicos: [], produtos: [{ descricao: "Duto flexível", observacao: "Térreo · Loja 1", quantidade: 2, valorUnitario: 50, valorTotal: 100 }], descontoProdutos: 10 };
    for (const descricao of ["Duto flexível — Térreo · Loja 1", "Duto flexível"]) {
      expect(precosAprovadosNaOs([{ descricao, quantidade: 2, valorTotal: 100, tipo: "PRODUTO", produtoId: null }], orc)).toEqual([{ valorTotal: 90, valorUnitario: 45 }]);
    }
  });

  it("quantidade × unitário = total da linha; o que nenhuma combinação fecha fica na maior", () => {
    const p = precosAprovadosNaOs(itensDaOs(), ORC);
    expect(p[0]).toEqual({ valorTotal: 1755, valorUnitario: 585 });
    // 3 un. e 15 un. só somam múltiplos de 3 centavos, e 700,00 não é: a peça de 3 fecha, a de 15 leva a diferença
    expect(p[2]).toEqual({ valorTotal: 242.82, valorUnitario: 80.94 });
    expect(p[3]).toEqual({ valorTotal: 457.18, valorUnitario: 30.48 });
  });
});

/** Sorteio com semente: os mesmos orçamentos em toda execução */
function sorteador(semente: number) {
  let x = semente;
  return (min: number, max: number) => { x = (x * 1103515245 + 12345) % 2147483648; return min + (x % (max - min + 1)); };
}
const cent = (v: number) => Math.round(v * 100);

describe("fatura direta do orçamento: os itens pelo preço aprovado, como na OS (decisão de 23/12)", () => {
  it("o orçamento do roteiro: as mesmas linhas da OS, sem desconto solto na fatura", () => {
    const f = faturaDoOrcamento({ id: "o1", ...ORC, despesas: [] });
    expect(f.linhas.map((l) => [l.valorTotal, l.valorUnitario])).toEqual([[1755, 585], [324, 162], [242.82, 80.94], [457.18, 30.48]]);
    expect([f.valorTotal, f.descontoValor, f.valorLiquido]).toEqual([2779, 0, 2779]);
  });

  it("a diferença de centavo vai inteira para o maior item", () => {
    expect(repartirNoMaior(100, [1, 1, 1])).toEqual([33.34, 33.33, 33.33]);
    // 90 em 10 / 10 / 13: 27,27 + 27,27 + 35,45 = 89,99; o centavo entra no maior
    expect(repartirNoMaior(90, [10, 10, 13])).toEqual([27.27, 27.27, 35.46]);
    expect(repartirNoMaior(0, [5, 5])).toEqual([0, 0]);
    expect(repartirNoMaior(10, [])).toEqual([]);
    // Muitas linhas de centavos: nenhuma fica negativa e a soma fecha
    const muitas = repartirNoMaior(0.5, Array.from({ length: 99 }, () => 0.01));
    expect(muitas.every((v) => v >= 0)).toBe(true);
    expect(cent(muitas.reduce((s, v) => s + v, 0))).toBe(50);
  });

  it("cinquenta itens com desconto e ISS: toda linha fecha com o unitário, e a soma é o total aprovado", () => {
    const servicos = Array.from({ length: 25 }, (_, i) => (i % 2 ? { id: `s${i}`, descricao: "Mão de obra", quantidade: 2.75 + (i % 4), valorUnitario: 118.47 } : { id: `s${i}`, descricao: "Instalação", quantidade: 1 + (i % 3), valorUnitario: 689.33 })).map((l) => ({ ...l, valorTotal: cent(l.quantidade * l.valorUnitario) / 100 }));
    const produtos = Array.from({ length: 25 }, (_, i) => (i % 2 ? { produtoId: "linha", descricao: "Linha frigorígena", quantidade: 12.35 + i, valorUnitario: 87.43 } : { produtoId: "evap", descricao: "Evaporadora", quantidade: 1 + (i % 3), valorUnitario: 5389.37 })).map((l) => ({ ...l, valorTotal: cent(l.quantidade * l.valorUnitario) / 100 }));
    const orc = { servicos, produtos, descontoServicos: 1040.51, descontoProdutos: 7166.12, issAliquota: 5 };
    const f = faturaDoOrcamento({ id: "o1", ...orc });
    expect(f.linhas.filter((l) => cent(l.quantidade * l.valorUnitario) !== cent(l.valorTotal))).toEqual([]);
    expect(f.linhas.reduce((s, l) => s + cent(l.valorTotal), 0)).toBe(cent(calcularOrcamento(orc).totalGeral));
  });

  it("uma linha só que não divide (3 un. por 100,00): a soma continua exata", () => {
    const f = faturaDoOrcamento({ id: "o1", servicos: [{ descricao: "Limpeza", quantidade: 3, valorUnitario: 40, valorTotal: 120 }], produtos: [], descontoServicos: 20 });
    expect(f.linhas.map((l) => [l.valorUnitario, l.valorTotal])).toEqual([[33.33, 100]]);
  });

  it("600 orçamentos sorteados: soma dos itens, base do ISS e líquido iguais ao orçamento, ao centavo, e iguais aos da OS", () => {
    const n = sorteador(20261223);
    for (let caso = 0; caso < 600; caso++) {
      const linha = <T extends object>(i: number, extra: T) => { const quantidade = n(1, 40) / (n(0, 3) ? 1 : 4); const valorUnitario = n(1, 250000) / 100; return { descricao: `Item ${i}`, quantidade, valorUnitario, valorTotal: cent(quantidade * valorUnitario) / 100, ordem: i, ...extra }; };
      const servicos = Array.from({ length: n(1, 7) }, (_, i) => linha(i, { id: `s${i}`, servicoId: "cat" }));
      const produtos = Array.from({ length: n(0, 6) }, (_, i) => linha(i, { produtoId: `p${i}` }));
      const despesas = Array.from({ length: n(0, 2) }, (_, i) => linha(i, {}));
      const soma = (l: { valorTotal: number }[]) => l.reduce((s, i) => s + cent(i.valorTotal), 0);
      const desconto = (total: number) => (n(0, 1) ? { d: n(0, 9999) / 100, t: "PERCENTUAL" as const } : { d: n(0, total) / 100, t: "VALOR" as const });
      const ds = desconto(soma(servicos)); const dp = desconto(soma(produtos));
      const orc = { servicos, produtos, descontoServicos: ds.d, tipoDescontoServicos: ds.t, descontoProdutos: dp.d, tipoDescontoProdutos: dp.t, issAliquota: n(0, 1) ? n(200, 500) / 100 : 0 };
      const t = calcularOrcamento({ ...orc, despesas });
      const f = faturaDoOrcamento({ id: "o1", ...orc, despesas });
      const msg = `caso ${caso}`;
      expect(soma(f.linhas), msg).toBe(cent(t.totalGeral));
      expect([cent(f.valorTotal), f.descontoValor, cent(f.valorLiquido)], msg).toEqual([cent(t.totalGeral), 0, cent(t.totalGeral)]);
      expect(f.linhas.every((l) => l.valorTotal >= 0), msg).toBe(true);
      // Base do ISS: serviços (e despesas, que saem como serviço) aprovados; a peça e o desconto dela não entram
      const base = soma(f.linhas.filter((l) => l.tipo === "SERVICO"));
      expect(base, msg).toBe(cent(t.totalServicos) + cent(t.totalDespesas));
      expect(cent(baseRetencoes({ valorTotal: f.valorTotal, valorLiquido: f.valorLiquido, itens: f.linhas })), msg).toBe(base);
      // A OS com os mesmos itens dá as mesmas linhas
      const itens = [
        ...servicos.map((s) => ({ ...s, orcamentoServicoId: s.id, tipo: "SERVICO", produtoId: null })),
        ...produtos.map((p) => ({ ...p, orcamentoServicoId: null, tipo: "PRODUTO" })),
      ];
      const os = faturaDaOs("os1", aprovados(itens as never[], orc as never) as never, []);
      const daFatura = f.linhas.filter((l) => !l.descricao.startsWith("Despesa"));
      expect(os.linhas.map((l) => cent(l.valorTotal)), msg).toEqual(daFatura.map((l) => cent(l.valorTotal)));
    }
  });
});
