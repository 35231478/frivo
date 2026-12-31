import { describe, expect, it } from "vitest";
import { totaisDoContrato } from "@/lib/contratos/itens";
import { descricaoDoOrcamento, itensDoOrcamentoNoContrato } from "@/lib/contratos/itens-do-orcamento";

const linha = (descricao: string, quantidade: number, valorUnitario: number, valorTotal = quantidade * valorUnitario) => ({ descricao, quantidade, valorUnitario, valorTotal });
const base = { codigo: "ORC-1", servicos: [], produtos: [], despesas: [] };
const liquido = (o: Parameters<typeof itensDoOrcamentoNoContrato>[0]) => {
  const r = itensDoOrcamentoNoContrato(o);
  return totaisDoContrato(r.itens, { tipo: r.desconto ? "VALOR" : null, valor: r.desconto }).liquido;
};

describe("os itens do orçamento no contrato que nasce dele", () => {
  it("serviço, produto e frete viram linhas; o desconto fica no contrato e o líquido é o total do orçamento", () => {
    const o = { ...base, totalGeral: 950, servicos: [{ servicoId: "s1", ...linha("Preventiva", 4, 200) }], produtos: [linha("Filtro", 2, 60)], despesas: [linha("Frete", 1, 80)] };
    expect(itensDoOrcamentoNoContrato(o)).toEqual({
      itens: [
        { servicoId: "s1", descricao: "Preventiva", quantidade: 4, valorUnitario: 200 },
        { servicoId: null, descricao: "Filtro", quantidade: 2, valorUnitario: 60 },
        { servicoId: null, descricao: "Frete", quantidade: 1, valorUnitario: 80 },
      ],
      desconto: 50,
    });
    expect(liquido(o)).toBe(950);
  });

  it("linha cujo total não sai de quantidade × unitário mantém o total", () => {
    // Material a mais no serviço: 2 × 100 com ajuste de 30
    expect(itensDoOrcamentoNoContrato({ ...base, totalGeral: 230, servicos: [{ servicoId: "s1", ...linha("Instalação", 2, 100, 230) }] }).itens).toEqual([
      { servicoId: "s1", descricao: "Instalação", quantidade: 2, valorUnitario: 115 },
    ]);
    // Dízima: 100 em 3 partes não fecha em centavos, vira uma unidade
    const tres = { ...base, totalGeral: 100, servicos: [{ servicoId: "s1", ...linha("Visita", 3, 33.33, 100) }] };
    expect(itensDoOrcamentoNoContrato(tres).itens).toEqual([{ servicoId: "s1", descricao: "Visita (3)", quantidade: 1, valorUnitario: 100 }]);
    expect(liquido(tres)).toBe(100);
  });

  it("ISS somado no total: a linha leva o preço que o cliente aprovou, com o serviço, e o líquido é o total", () => {
    // 4 × 310,00 com 3% de desconto e 5% de ISS = 1.262,94: no documento, 4 × 325,50 com 39,06 de desconto
    const o = { ...base, totalGeral: 1262.94, issAliquota: 5, descontoServicos: 3, tipoDescontoServicos: "PERCENTUAL" as const, servicos: [{ servicoId: "s1", ...linha("Preventiva", 4, 310) }] };
    expect(itensDoOrcamentoNoContrato(o)).toEqual({ itens: [{ servicoId: "s1", descricao: "Preventiva", quantidade: 4, valorUnitario: 325.5 }], desconto: 39.06 });
    expect(liquido(o)).toBe(1262.94);
    // Com produto junto, só o serviço leva o imposto
    const comPeca = { ...base, totalGeral: 220, issAliquota: 5, servicos: [{ servicoId: "s1", ...linha("Troca", 2, 50) }], produtos: [linha("Filtro", 1, 115)] };
    expect(itensDoOrcamentoNoContrato(comPeca).itens.map((i) => i.valorUnitario)).toEqual([52.5, 115]);
    expect(liquido(comPeca)).toBe(220);
  });

  it("total maior que as linhas, sem o ISS que explique, ou sem linhas: uma linha só, com o total", () => {
    for (const servicos of [[], [{ servicoId: "s1", ...linha("Preventiva", 1, 100) }]]) {
      expect(itensDoOrcamentoNoContrato({ ...base, totalGeral: 105, servicos })).toEqual({ itens: [{ servicoId: null, descricao: "Orçamento ORC-1", quantidade: 1, valorUnitario: 105 }], desconto: null });
    }
    expect(itensDoOrcamentoNoContrato({ ...base, totalGeral: 0 })).toEqual({ itens: [], desconto: null });
  });

  it("a descrição não repete o nome", () => {
    expect(descricaoDoOrcamento("Limpeza química", "Limpeza química")).toBe("Limpeza química");
    expect(descricaoDoOrcamento("Limpeza", "Troca de filtros")).toBe("Limpeza\n\nTroca de filtros");
    expect(descricaoDoOrcamento("Limpeza", null)).toBe("Limpeza");
    expect(descricaoDoOrcamento(null, "Troca")).toBe("Troca");
  });
});
