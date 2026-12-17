/**
 * R6 (teste de campo 05/12): o a pagar em aberto no previsto. A aba Previsto saiu no F4 (o fluxo diário,
 * docs/fluxo-extrato/proposta.md, Parte 4): o a pagar em aberto entra no fluxo diário pela regra do extrato
 * (tests/unit/r6-fluxo-previsto-pg.test.ts), e o "Saldo previsto" ficou no Painel financeiro (pergunta 3). Aqui, o
 * que o painel ainda usa de lib/financeiro/fluxo-caixa:
 *  - contas a pagar EM ABERTO (pendente, paga em parte, vencida);
 *  - saldo previsto = A receber + Atrasado + A faturar − A pagar (centavos).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { saldoPrevisto, STATUS_PAGAR_EM_ABERTO } from "@/lib/financeiro/fluxo-caixa";
import { PAGAR_EM_ABERTO } from "@/lib/financeiro/extrato";

const ler = (f: string) => readFileSync(path.resolve(__dirname, "../..", f), "utf8");

describe("R6: quais contas a pagar estão em aberto", () => {
  it("em aberto = pendente, paga em parte e vencida (o enum sem a paga e a cancelada); o extrato usa a mesma lista", () => {
    expect([...STATUS_PAGAR_EM_ABERTO]).toEqual(["PENDENTE", "PAGO_PARCIAL", "VENCIDO"]);
    expect([...PAGAR_EM_ABERTO]).toEqual([...STATUS_PAGAR_EM_ABERTO]);
    const enumSchema = ler("prisma/schema.prisma").match(/enum StatusContaPagar \{([^}]*)\}/)![1].split(/\s+/).filter(Boolean);
    expect(enumSchema.filter((s) => !(STATUS_PAGAR_EM_ABERTO as readonly string[]).includes(s))).toEqual(["PAGO_TOTAL", "CANCELADO"]);
  });
});

describe("R6: saldo previsto (Painel financeiro)", () => {
  it("saldo previsto = A receber + Atrasado + A faturar − A pagar (em centavos; pode ficar negativo; FIN-10)", () => {
    expect(saldoPrevisto({ aReceber: 1000, atrasado: 300, aFaturar: 0, aPagar: 800.5 })).toBe(499.5);
    expect(saldoPrevisto({ aReceber: 0.1, atrasado: 0.2, aFaturar: 0, aPagar: 0 })).toBe(0.3);
    expect(saldoPrevisto({ aReceber: 100, atrasado: 0, aFaturar: 0, aPagar: 250 })).toBe(-150);
    expect(saldoPrevisto({ aReceber: 100, atrasado: 50, aFaturar: 5630, aPagar: 250 })).toBe(5530);
  });

  it("o painel usa a função e o mesmo 'em aberto'", () => {
    const srv = ler("lib/financeiro-server.ts");
    expect(srv).toMatch(/saldoPrevisto: saldoPrevisto\(\{ aReceber: contasAReceberMes, atrasado: 0, aFaturar: faturar\.valor, aPagar: totalAPagarMes \}\)/);
    // Varredura 16/12: o painel conta o a pagar do mês pelo filtro da lista que o link abre (card EM_ABERTO), e esse
    // filtro usa a mesma lista "em aberto" do fluxo de caixa
    expect(srv).toMatch(/prisma\.contaPagar\.aggregate\(\{ where: naListaPagar\(f\.aPagarMes\)/);
    expect(ler("lib/listas/filtros.ts")).toMatch(/const PAGAR_ABERTA: string\[\] = \[\.\.\.STATUS_PAGAR_EM_ABERTO\]/);
  });
});
