import { describe, expect, it } from "vitest";
import { gruposPorRetencao, type LinhaDaOrigem } from "@/lib/faturamento/separar-por-retencao";

const l = (grupo: string, servico: LinhaDaOrigem["servico"], valorTotal = 100, tipo = "SERVICO"): LinhaDaOrigem => ({ grupo, servico, valorTotal, tipo });
const RETEM = { issRetido: true, aliquotaISS: 5 };
const LIVRE = { issRetido: false, aliquotaISS: 5 };

describe("uma fatura por retenção", () => {
  it("todas iguais: uma fatura só, como sempre", () => {
    expect(gruposPorRetencao([l("contrato:a", LIVRE), l("contrato:b", LIVRE), l("os:1", null)], 5)).toEqual([["contrato:a", "contrato:b", "os:1"]]);
    expect(gruposPorRetencao([l("contrato:a", RETEM), l("contrato:b", RETEM)], 5)).toEqual([["contrato:a", "contrato:b"]]);
  });

  it("um retém e o outro não: duas faturas, na ordem das origens", () => {
    expect(gruposPorRetencao([l("contrato:a", RETEM), l("contrato:b", LIVRE), l("os:1", RETEM), l("orcamento:2", null)], 5))
      .toEqual([["contrato:a", "os:1"], ["contrato:b", "orcamento:2"]]);
  });

  it("alíquotas diferentes também separam; a do serviço sem alíquota é a da empresa", () => {
    expect(gruposPorRetencao([l("contrato:a", { issRetido: true, aliquotaISS: 2 }), l("contrato:b", { issRetido: true })], 5)).toEqual([["contrato:a"], ["contrato:b"]]);
    expect(gruposPorRetencao([l("contrato:a", RETEM), l("contrato:b", { issRetido: true })], 5)).toEqual([["contrato:a", "contrato:b"]]);
  });

  it("imposto federal marcado no serviço separa igual ao ISS", () => {
    expect(gruposPorRetencao([l("contrato:a", { retInss: true, aliquotaINSS: 11 }), l("contrato:b", LIVRE)], 5)).toHaveLength(2);
  });

  it("a origem só de produto acompanha a primeira fatura", () => {
    expect(gruposPorRetencao([l("os:1", null, 80, "PRODUTO"), l("contrato:a", RETEM), l("contrato:b", LIVRE)], 5)).toEqual([["contrato:a", "os:1"], ["contrato:b"]]);
    expect(gruposPorRetencao([l("os:1", null, 80, "PRODUTO")], 5)).toEqual([["os:1"]]);
    expect(gruposPorRetencao([], 5)).toEqual([]);
  });
});
