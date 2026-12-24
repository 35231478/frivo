import { describe, expect, it } from "vitest";
import { casarComprovantes, lerPagina, type ContaParaComprovante } from "@/lib/financeiro/comprovantes";

/** O PDF do banco com um comprovante por página: o que cada página diz e a conta dela. Dados fictícios. */
const CODIGO = "03399100000000500009876543210987654321098765";
const LINHA47 = "34191790010104351004791020150008291070026000123";
const conta = (id: string, d: Partial<ContaParaComprovante> = {}): ContaParaComprovante => ({
  id, numero: id.toUpperCase(), fornecedor: "Refrigeração Polar Ltda", documento: "12.345.678/0001-90", descricao: "Peças", saldo: 1000, vencimento: "2026-11-10",
  linhaDigitavel: null, codigoBarras: null, contaBancariaId: "cb1", pagamento: null, ...d,
});

describe("Comprovantes: o que a página diz", () => {
  it("valor pago (não o do documento), data do pagamento (não o vencimento) e os dígitos", () => {
    const p = lerPagina("Comprovante de pagamento Valor do documento: R$ 1.000,00 Juros: R$ 20,33 Valor pago: R$ 1.020,33 Vencimento: 10/11/2026 Data do pagamento: 11/11/2026", 3);
    expect(p).toMatchObject({ pagina: 3, valor: 1020.33, data: "2026-11-11", agendado: false });
  });
  it("Pix: Valor e Realizado em; data que não existe e página sem nada ficam vazias", () => {
    expect(lerPagina("Pix enviado Valor R$ 85,40 Realizado em 05/11/2026 às 10:12", 1)).toMatchObject({ valor: 85.4, data: "2026-11-05" });
    expect(lerPagina("Valor pago 10,00 Data do pagamento 31/02/2026", 1)).toMatchObject({ valor: 10, data: null });
    expect(lerPagina("Obrigado por usar o banco", 1)).toMatchObject({ valor: null, data: null });
  });
  it("agendamento não é pagamento; o agendado que já foi pago é", () => {
    expect(lerPagina("Comprovante de agendamento Valor R$ 10,00 Pagamento agendado para 20/11/2026", 1).agendado).toBe(true);
    expect(lerPagina("Pagamento agendado, efetivado em 20/11/2026. Valor pago R$ 10,00", 1).agendado).toBe(false);
  });
});

describe("Comprovantes: a conta de cada página", () => {
  it("o código de barras decide, mesmo com o valor diferente (juros) e duas contas iguais do fornecedor", () => {
    const contas = [conta("a"), conta("b", { linhaDigitavel: LINHA47 }), conta("c", { codigoBarras: CODIGO })];
    const pontuada = `${LINHA47.slice(0, 5)}.${LINHA47.slice(5, 10)} ${LINHA47.slice(10, 32)} ${LINHA47.slice(32)}`;
    const r = casarComprovantes([lerPagina(`Refrigeração Polar ${pontuada} Valor pago 1.020,33 Data do pagamento 11/11/2026`, 1)], contas);
    expect(r[0]).toMatchObject({ situacao: "achada", contaId: "b" });
  });
  it("sem código: só quando uma conta do fornecedor tem o valor; com duas iguais a pessoa escolhe, as mais prováveis primeiro", () => {
    const pix = lerPagina("Pix enviado Para REFRIGERACAO POLAR LTDA Valor R$ 1.000,00 Realizado em 09/11/2026", 1);
    expect(casarComprovantes([pix], [conta("a"), conta("outra", { fornecedor: "Tubos do Sul", documento: null })])[0].contaId).toBe("a");
    const duas = casarComprovantes([pix], [conta("longe", { vencimento: "2026-12-10" }), conta("perto"), conta("nada", { fornecedor: "Tubos do Sul", documento: null, saldo: 5 })])[0];
    expect(duas).toMatchObject({ situacao: "escolher", contaId: null, opcoes: ["perto", "longe", "nada"] });
  });
  it("só o valor igual, sem o nome, não basta; agendamento não acha conta; duas páginas não ficam com a mesma conta", () => {
    expect(casarComprovantes([lerPagina("Valor R$ 1.000,00 Realizado em 09/11/2026", 1)], [conta("a")])[0]).toMatchObject({ situacao: "escolher", opcoes: ["a"] });
    expect(casarComprovantes([lerPagina("Agendamento Refrigeração Polar Valor R$ 1.000,00", 1)], [conta("a")])[0]).toMatchObject({ situacao: "agendado", contaId: null, opcoes: [] });
    const t = "Refrigeração Polar Valor pago R$ 1.000,00 Data do pagamento 10/11/2026";
    expect(casarComprovantes([lerPagina(t, 1), lerPagina(t, 2)], [conta("a")]).map((x) => x.contaId)).toEqual(["a", null]);
  });
  it("a já paga sem comprovante casa pelo valor que saiu", () => {
    const r = casarComprovantes([lerPagina("Refrigeração Polar Valor pago R$ 1.020,33 Data do pagamento 11/11/2026", 1)], [conta("a", { saldo: 0, pagamento: { id: "p1", valor: 1020.33, data: "2026-11-11" } })]);
    expect(r[0].contaId).toBe("a");
  });
});
