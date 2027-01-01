/** O boleto da fatura da OS antes da nota: o aviso curto, de que fatura é e a nota que sai depois com outro valor */
import { describe, expect, it } from "vitest";
import { avisoBoletoSemNota, avisoNotaDiferente, cobreOs, ehAvisoSemNota, liquidoPelasNotas, type NotaDaFatura } from "@/lib/faturamento/boleto-sem-nota";

const limpa = (s: string | null) => s && s.replace(/\u00a0/g, " ");
const BOLETO = new Date("2026-12-15T12:00:00Z"), DEPOIS = new Date("2026-12-16T12:00:00Z"), ANTES = new Date("2026-12-14T12:00:00Z");

describe("o aviso antes de emitir", () => {
  it("sem retenção, só a nota; com retenção, o líquido; parcelada, a soma dos boletos", () => {
    expect(avisoBoletoSemNota({ valor: 350, retido: 0 })).toBe("A nota ainda não foi emitida.");
    expect(limpa(avisoBoletoSemNota({ valor: 905, retido: 160 }))).toBe("A nota ainda não foi emitida. O boleto sai pelo líquido: R$ 905,00.");
    expect(limpa(avisoBoletoSemNota({ valor: 905, retido: 160, boletos: 3 }))).toBe("A nota ainda não foi emitida. Os 3 boletos somam o líquido: R$ 905,00.");
    expect(avisoBoletoSemNota({ valor: 350, retido: 0, comNota: true })).toBe("Falta emitir nota desta fatura.");
    for (const comNota of [true, false]) expect(ehAvisoSemNota(avisoBoletoSemNota({ valor: 1, retido: 1, comNota }))).toBe(true);
    expect(ehAvisoSemNota("O e-mail não sai.")).toBe(false);
  });
});

describe("a fatura é da OS", () => {
  it("a da OS e a do orçamento que gerou a OS; contrato, orçamento sem OS e fatura à mão não", () => {
    expect(cobreOs({ avulsa: true, itens: [{ ordemServicoId: "o1" }] })).toBe(true);
    expect(cobreOs({ avulsa: true, itens: [{ orcamento: { osGerada: { id: "o1" } } }] })).toBe(true);
    expect(cobreOs({ avulsa: true, itens: [{ orcamento: { osGerada: null } }] })).toBe(false);
    expect(cobreOs({ avulsa: false, itens: [{ ordemServicoId: "o1" }] })).toBe(false);
    expect(cobreOs({ avulsa: true, itens: [] })).toBe(false);
  });
});

describe("a nota saiu depois com outro valor", () => {
  // Serviço 1.000,00 com ISS 5% e INSS 11% retidos, mais 65,00 de material: fatura 1.065,00, líquido 905,00
  const fatura = { valorTotal: 1065, valorLiquido: 1065, valorRetencoes: 160, retIssAliquota: 5, retInssAliquota: 11, itens: [{ id: "s1", tipo: "SERVICO", valorTotal: 1000 }, { id: "p1", tipo: "PRODUTO", valorTotal: 65 }] };
  const nota = (x: Partial<NotaDaFatura> = {}): NotaDaFatura => ({ status: "CONCLUIDO", valorServicos: 1000, valorDesconto: 0, aliquotaIss: 5, issRetido: true, criadoEm: DEPOIS, autorizadaEm: DEPOIS, itens: [{ medicaoItemId: "s1" }], ...x });
  const boleto = { valor: 905, boletoStatus: "EMITIDO", boletoEmitidoEm: BOLETO };
  const aviso = (notas: NotaDaFatura[], cobrancas: any[] = [boleto]) => limpa(avisoNotaDiferente(fatura, notas, cobrancas));

  it("a mesma conta: nada a avisar", () => {
    expect(liquidoPelasNotas(fatura, [nota()])).toBe(905);
    expect(aviso([nota()])).toBeNull();
  });
  it("outro valor: o líquido pela nota, o do boleto, e que ele não muda sozinho", () => {
    expect(aviso([nota({ issRetido: false })])).toBe("A nota saiu com valor diferente do boleto. Líquido pela nota: R$ 955,00. Boleto: R$ 905,00. O boleto não muda sozinho.");
    // 900,00 de serviço: ISS 45,00, INSS 99,00 e os 65,00 de material
    expect(aviso([nota({ valorServicos: 900 })])).toContain("Líquido pela nota: R$ 821,00.");
    expect(aviso([nota({ valorServicos: 900 })], [{ ...boleto, valor: 452.5 }, { ...boleto, valor: 452.5, boletoStatus: "PAGO" }]))
      .toBe("A nota saiu com valor diferente do boleto. Líquido pela nota: R$ 821,00. Cobranças: R$ 905,00. Os boletos não mudam sozinhos.");
  });
  it("não avisa com um serviço ainda fora de nota, com a nota de antes do boleto, recusada ou sem boleto", () => {
    expect(aviso([nota({ valorServicos: 400, itens: [{ medicaoItemId: "outro" }] })])).toBeNull();
    expect(aviso([nota({ valorServicos: 900, criadoEm: ANTES, autorizadaEm: ANTES })])).toBeNull();
    expect(aviso([nota({ valorServicos: 900, status: "REJEITADO" })])).toBeNull();
    expect(aviso([nota({ valorServicos: 900 })], [{ valor: 905 }])).toBeNull();
    expect(aviso([nota({ valorServicos: 900 })], [{ ...boleto, boletoStatus: "CANCELADO" }])).toBeNull();
  });
  it("a nota importada, emitida antes e registrada depois do boleto, avisa", () => {
    expect(aviso([nota({ issRetido: false, autorizadaEm: ANTES })])).toContain("R$ 955,00");
  });
  it("um centavo por nota é arredondamento do ISS, e não diferença", () => {
    expect(aviso([nota()], [{ ...boleto, valor: 905.01 }])).toBeNull();
    expect(aviso([nota()], [{ ...boleto, valor: 905.02 }])).not.toBeNull();
  });
});
