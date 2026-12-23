/**
 * Decisões D10 e D11 (auditoria 05/12, F16): as regras puras de contas a pagar que a tela e o servidor usam.
 *  - D11: quanto do pagamento passa do saldo (juros ou multa), em centavos;
 *  - D10: quando um pagamento pode ser estornado, e a linha do estorno no histórico.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ajusteDoTotal, conferirEncargosPagamento, jurosMultaDoPagamento, motivoNaoEstornarPagamento, textoDoEstorno, ROTULO_JUROS_MULTA } from "@/lib/financeiro/pagamento-pagar";

describe("PR D: o servidor confere juros, multa e desconto contra o saldo de agora", () => {
  const ok = (jurosMulta: number, multa: number, desconto: number) => ({ partes: { jurosMulta, multa, desconto } });
  it("sem desconto: a regra do D11 de sempre (a multa vai junto, como parte de juros e multa)", () => {
    expect(conferirEncargosPagamento(400, 1000, {})).toEqual(ok(0, 0, 0));
    expect(conferirEncargosPagamento(1050, 1000, { jurosMulta: 50, multa: 20 })).toEqual(ok(50, 20, 0));
    expect(conferirEncargosPagamento(1050, 1000, { jurosMulta: 40 })).toMatchObject({ status: 409, erro: expect.stringContaining("O valor passa do saldo") });
    expect(conferirEncargosPagamento(1000, 1000, { jurosMulta: 20 })).toEqual({ status: 409, erro: "O saldo da conta mudou. Confira o valor e tente de novo." });
  });
  it("com desconto: só na quitação (valor − juros e multa + desconto fecha o saldo)", () => {
    expect(conferirEncargosPagamento(950, 1000, { desconto: 50 })).toEqual(ok(0, 0, 50));
    expect(conferirEncargosPagamento(962.5, 1000, { jurosMulta: 12.5, multa: 2.5, desconto: 50 })).toEqual(ok(12.5, 2.5, 50));
    expect(conferirEncargosPagamento(0.5, 0.3, { jurosMulta: 0.3, multa: 0.2, desconto: 0.1 })).toEqual(ok(0.3, 0.2, 0.1));
    // parcial com desconto, ou o saldo mudou desde que a tela abriu
    expect(conferirEncargosPagamento(500, 1000, { desconto: 50 })).toMatchObject({ status: 409, erro: expect.stringContaining("Desconto só na quitação") });
  });
  it("a multa é parte de juros e multa; nada negativo", () => {
    expect(conferirEncargosPagamento(1050, 1000, { jurosMulta: 50, multa: 60 })).toMatchObject({ status: 400 });
    expect(conferirEncargosPagamento(1000, 1000, { desconto: -1 })).toMatchObject({ status: 400 });
  });
  it("o total da conta: + juros e multa − desconto; o estorno desfaz o mesmo tanto", () => {
    expect(ajusteDoTotal({ jurosMulta: 12.5, desconto: 50 })).toBe(-37.5);
    expect(ajusteDoTotal({ jurosMulta: null, desconto: 0 })).toBe(0);
    expect(ajusteDoTotal({ jurosMulta: "15.30" })).toBe(15.3);
  });
});

describe("D11: juros ou multa do pagamento", () => {
  it("até o saldo: zero (parcial e quitação seguem como antes)", () => {
    expect(jurosMultaDoPagamento(400, 1000)).toBe(0);
    expect(jurosMultaDoPagamento(1000, 1000)).toBe(0);
    expect(jurosMultaDoPagamento(0, 1000)).toBe(0);
  });
  it("acima do saldo: a diferença, em centavos (sem resto de ponto flutuante)", () => {
    expect(jurosMultaDoPagamento(1050, 1000)).toBe(50);
    expect(jurosMultaDoPagamento(650.25, 600)).toBe(0.25 + 50);
    expect(jurosMultaDoPagamento(0.3, 0.1)).toBe(0.2);
    expect(jurosMultaDoPagamento(100.004, 100)).toBe(0); // menos de meio centavo não é juros
  });
  it("conta já quitada (saldo zero): tudo o que for pago é juros ou multa", () => {
    expect(jurosMultaDoPagamento(30, 0)).toBe(30);
    expect(jurosMultaDoPagamento(30, -5)).toBe(30);
  });
  it("um rótulo só", () => expect(ROTULO_JUROS_MULTA).toBe("Juros ou multa"));
});

describe("D10: estorno", () => {
  it("pode: pagamento valendo em conta não cancelada (inclusive quitada)", () => {
    expect(motivoNaoEstornarPagamento({ status: "PAGO_TOTAL" }, { estornadoEm: null })).toBeNull();
    expect(motivoNaoEstornarPagamento({ status: "PAGO_PARCIAL" }, {})).toBeNull();
  });
  it("não pode: já estornado, conta cancelada, pagamento inexistente", () => {
    expect(motivoNaoEstornarPagamento({ status: "PAGO_TOTAL" }, { estornadoEm: new Date() })).toBe("Este pagamento já foi estornado. Atualize a página.");
    expect(motivoNaoEstornarPagamento({ status: "CANCELADO" }, {})).toBe("Conta cancelada: o estorno não se aplica.");
    expect(motivoNaoEstornarPagamento({ status: "PAGO_TOTAL" }, null)).toBe("Pagamento não encontrado. Atualize a página.");
  });
  it("a linha do histórico: quem, quando (hora de Brasília) e o motivo", () => {
    expect(textoDoEstorno({ estornadoEm: "2026-11-06T13:30:00.000Z", estornadoPor: "Ana Souza", motivoEstorno: "Lançado em dobro" }))
      .toBe("Estornado em 06/11/2026 às 10:30 por Ana Souza. Motivo: Lançado em dobro");
    expect(textoDoEstorno({ estornadoEm: "2026-11-06T13:30:00.000Z", estornadoPor: null, motivoEstorno: null })).toBe("Estornado em 06/11/2026 às 10:30.");
    expect(textoDoEstorno({ estornadoEm: null })).toBeNull();
  });
  it("o estorno não apaga: as rotas de pagamento não têm DELETE nem apagam pagamento", () => {
    const raiz = path.resolve(__dirname, "../..");
    for (const arq of ["app/api/contas-pagar/[id]/pagamentos/route.ts", "app/api/contas-pagar/[id]/pagamentos/estornar/route.ts", "lib/financeiro/pagamento-pagar-server.ts"]) {
      const src = readFileSync(path.join(raiz, arq), "utf8");
      expect(src, arq).not.toMatch(/export async function DELETE/);
      expect(src, arq).not.toMatch(/pagamentoContaPagar\.delete/);
    }
    // e a mesma permissão de pagar (Financeiro › Fluxo de caixa)
    expect(readFileSync(path.join(raiz, "app/api/contas-pagar/[id]/pagamentos/estornar/route.ts"), "utf8")).toContain('exigirPermissao("financeiro", "fluxoCaixa")');
  });
});
