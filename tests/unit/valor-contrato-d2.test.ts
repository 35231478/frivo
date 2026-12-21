/** D2 (como no CA): regras puras da mudança de valor no meio da vigência (lib/contratos/valor-contrato) */
import { describe, expect, it } from "vitest";
import { descricaoDaParcela, motivoDoValor, perguntarComoAplicar, tituloDoHistoricoSemTroca, valorMudou } from "@/lib/contratos/valor-contrato";

const P = { id: "p", refAno: 2027, refMes: 1, vencimento: "2027-01-10", valor: 4100, numero: 2, total: 24 };
const sp = (t: string) => t.replace(/\u00a0/g, " ");

describe("D2: valor do contrato no meio da vigência", () => {
  it("pergunta só no contrato Ativo, com parcela prevista e valor diferente (centavo conta; arredondamento não)", () => {
    expect(perguntarComoAplicar({ status: "ATIVO", valorAntes: 4100, valorDepois: 4500, proxima: P })).toBe(true);
    expect(perguntarComoAplicar({ status: "ATIVO", valorAntes: 4100, valorDepois: 4100.001, proxima: P })).toBe(false);
    expect(perguntarComoAplicar({ status: "ATIVO", valorAntes: 4100, valorDepois: 4500, proxima: null })).toBe(false);
    expect(perguntarComoAplicar({ status: "SUSPENSO", valorAntes: 4100, valorDepois: 4500, proxima: P })).toBe(false);
    expect(valorMudou(null, 0)).toBe(false);
    expect(valorMudou(10, 10.01)).toBe(true);
  });

  it("a parcela: número de/até e a referência (mensal, a cada 3 meses, contrato sem fim)", () => {
    expect(descricaoDaParcela(P)).toBe("parcela 2/24, Ref. 01/2027");
    expect(descricaoDaParcela({ ...P, total: 8 }, "TRIMESTRAL")).toBe("parcela 2/8, Ref. jan–mar/2027");
    expect(descricaoDaParcela({ ...P, total: null })).toBe("parcela 2, Ref. 01/2027");
  });

  it("o motivo do Histórico guarda o antes e o depois, nos três casos", () => {
    expect(sp(motivoDoValor({ antes: 4100, depois: 4500, aplicar: "TODAS", proxima: P })))
      .toBe("Valor: R$ 4.100,00 → R$ 4.500,00, em todas as próximas parcelas (a partir da parcela 2/24, Ref. 01/2027).");
    expect(sp(motivoDoValor({ antes: 4100, depois: 4500, aplicar: "PROXIMA", proxima: P })))
      .toBe("Valor só da parcela 2/24, Ref. 01/2027 (vence 10/01/2027): R$ 4.100,00 → R$ 4.500,00. O contrato e as demais parcelas seguem com R$ 4.100,00.");
    expect(sp(motivoDoValor({ antes: 4100, depois: 4500, aplicar: null, proxima: null }))).toBe("Valor: R$ 4.100,00 → R$ 4.500,00.");
  });

  it("o título da linha do Histórico sem troca de status vem do motivo (antes, toda linha assim era 'Vendedor trocado')", () => {
    expect(tituloDoHistoricoSemTroca("Valor: R$ 1,00 → R$ 2,00.")).toBe("Valor alterado");
    expect(tituloDoHistoricoSemTroca("Valor só da parcela 2/24, Ref. 01/2027: R$ 1,00 → R$ 2,00.")).toBe("Valor alterado");
    expect(tituloDoHistoricoSemTroca("Renovação: vigência de 30/11/2027 para 30/11/2028")).toBe("Contrato renovado");
    expect(tituloDoHistoricoSemTroca("Vendedor: Vitor → Paula. Motivo: x")).toBe("Vendedor trocado");
    expect(tituloDoHistoricoSemTroca(null)).toBe("Contrato alterado");
  });
});
