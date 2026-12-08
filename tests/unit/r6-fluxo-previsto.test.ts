/**
 * R6 (teste de campo 05/12): Fluxo de caixa, aba Previsto com o a pagar. Regras puras (lib/financeiro/fluxo-caixa):
 *  - contas a pagar EM ABERTO (pendente, paga em parte, vencida) pelo vencimento, no dia de Brasília; cancelada, paga,
 *    sem saldo ou sem vencimento ficam fora;
 *  - a paga em parte entra pelo que falta pagar (o saldo da conta, o mesmo da ficha);
 *  - o total soma exatamente a lista (centavos); saldo previsto = A receber + Atrasado − A pagar;
 *  - a semana do mês é uma regra só (a receber e a pagar).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  contaPagarNoPrevisto, montarAPagarPrevisto, saldoPrevisto, semanaDoMes, STATUS_PAGAR_EM_ABERTO,
  type ContaPagarPrevisto,
} from "@/lib/financeiro/fluxo-caixa";

const ler = (f: string) => readFileSync(path.resolve(__dirname, "../..", f), "utf8");
const DEZEMBRO = { de: "2026-12-01", ate: "2026-12-31" };

const conta = (id: string, valorTotal: number, venc: string | null, extra: Partial<ContaPagarPrevisto> = {}): ContaPagarPrevisto => ({
  id, numero: `CP-${id}`, descricao: "Gás refrigerante", valorTotal, saldoRestante: valorTotal, status: "PENDENTE",
  dataVencimento: venc ? new Date(venc) : null, nome: "Refrigeração Polar", ...extra,
});

describe("R6: quais contas a pagar entram no Previsto", () => {
  it("em aberto = pendente, paga em parte e vencida (o enum sem a paga e a cancelada)", () => {
    expect([...STATUS_PAGAR_EM_ABERTO]).toEqual(["PENDENTE", "PAGO_PARCIAL", "VENCIDO"]);
    const enumSchema = ler("prisma/schema.prisma").match(/enum StatusContaPagar \{([^}]*)\}/)![1].split(/\s+/).filter(Boolean);
    expect(enumSchema.filter((s) => !(STATUS_PAGAR_EM_ABERTO as readonly string[]).includes(s))).toEqual(["PAGO_TOTAL", "CANCELADO"]);
  });

  it("cancelada, paga, sem saldo e sem vencimento ficam fora", () => {
    const d = "2026-12-10T00:00:00.000Z";
    expect(contaPagarNoPrevisto(conta("a", 100, d))).toBe(true);
    expect(contaPagarNoPrevisto(conta("b", 100, d, { status: "VENCIDO" }))).toBe(true);
    expect(contaPagarNoPrevisto(conta("c", 100, d, { status: "PAGO_PARCIAL", saldoRestante: 40 }))).toBe(true);
    expect(contaPagarNoPrevisto(conta("d", 100, d, { status: "CANCELADO" }))).toBe(false);
    expect(contaPagarNoPrevisto(conta("e", 100, d, { status: "PAGO_TOTAL", saldoRestante: 0 }))).toBe(false);
    expect(contaPagarNoPrevisto(conta("f", 100, d, { saldoRestante: 0 }))).toBe(false);
    expect(contaPagarNoPrevisto(conta("g", 100, null))).toBe(false);
  });
});

describe("R6: montarAPagarPrevisto", () => {
  it("pelo vencimento no dia de Brasília: dia gravado vale o próprio dia; instante vale o dia em Brasília", () => {
    const r = montarAPagarPrevisto([
      conta("a", 10, "2026-12-01T00:00:00.000Z"), // dia civil 01/12: entra
      conta("b", 20, "2026-12-01T02:00:00.000Z"), // 30/11 às 23h em Brasília: fica em novembro
      conta("c", 30, "2027-01-01T02:00:00.000Z"), // 31/12 às 23h em Brasília: entra
      conta("d", 40, "2027-01-01T00:00:00.000Z"), // dia civil 01/01: fica em janeiro
      conta("e", 50, "2026-12-15T12:00:00.000Z"), // NF-e (meio-dia UTC): 15/12
    ], DEZEMBRO);
    expect(r.contas.map((c) => [c.id, c.dia])).toEqual([["a", "2026-12-01"], ["e", "2026-12-15"], ["c", "2026-12-31"]]);
    expect(r.total).toBe(90);
  });

  it("a paga em parte entra pelo que falta pagar (o saldo da conta), marcada como parcial; o link é a ficha", () => {
    const r = montarAPagarPrevisto([
      conta("p", 600, "2026-12-05T00:00:00.000Z", { status: "PAGO_PARCIAL", saldoRestante: 400 }),
      conta("v", 250, "2026-12-03T00:00:00.000Z", { status: "VENCIDO" }),
    ], DEZEMBRO);
    expect(r.contas.map((c) => [c.numero, c.valor, c.valorTotal, c.parcial, c.status, c.href])).toEqual([
      ["CP-v", 250, 250, false, "VENCIDO", "/financeiro/contas-pagar/v"],
      ["CP-p", 400, 600, true, "PAGO_PARCIAL", "/financeiro/contas-pagar/p"],
    ]);
    expect(r.total).toBe(650);
  });

  it("cancelada e paga não entram; o total soma a lista em centavos", () => {
    const r = montarAPagarPrevisto([
      conta("x", 0.1, "2026-12-02T00:00:00.000Z"),
      conta("y", 0.2, "2026-12-02T00:00:00.000Z"),
      conta("z", 999, "2026-12-02T00:00:00.000Z", { status: "CANCELADO" }),
      conta("w", 777, "2026-12-02T00:00:00.000Z", { status: "PAGO_TOTAL", saldoRestante: 0 }),
    ], DEZEMBRO);
    expect(r.contas.map((c) => c.id)).toEqual(["x", "y"]);
    expect(r.total).toBe(0.3);
  });

  it("sem período (null): todas as em aberto", () => {
    expect(montarAPagarPrevisto([conta("a", 5, "2020-01-01T00:00:00.000Z"), conta("b", 7, "2030-01-01T00:00:00.000Z")], null).total).toBe(12);
  });
});

describe("R6: saldo previsto e semanas", () => {
  it("saldo previsto = A receber + Atrasado + A faturar − A pagar (em centavos; pode ficar negativo; FIN-10)", () => {
    expect(saldoPrevisto({ aReceber: 1000, atrasado: 300, aFaturar: 0, aPagar: 800.5 })).toBe(499.5);
    expect(saldoPrevisto({ aReceber: 0.1, atrasado: 0.2, aFaturar: 0, aPagar: 0 })).toBe(0.3);
    expect(saldoPrevisto({ aReceber: 100, atrasado: 0, aFaturar: 0, aPagar: 250 })).toBe(-150);
    expect(saldoPrevisto({ aReceber: 100, atrasado: 50, aFaturar: 5630, aPagar: 250 })).toBe(5530);
  });

  it("semana do mês: 1 a 7 = 1, 8 a 14 = 2, 15 a 21 = 3, 22 a 28 = 4, 29 em diante = 5", () => {
    expect([1, 7, 8, 14, 15, 21, 22, 28, 29, 31].map(semanaDoMes)).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
  });
});

describe("R6: um jeito só", () => {
  it("a página usa as regras da lib (semana, saldo, a pagar do servidor) e a permissão de ver contas a pagar", () => {
    const src = ler("app/(dashboard)/financeiro/fluxo-caixa/page.tsx");
    expect(src).not.toMatch(/Math\.min\(4, Math\.floor/);
    expect(src).toMatch(/const semana = semanaDoMes\(dia\)/);
    expect(src).toMatch(/saldoPrevisto\(\{ aReceber: totalAReceberMes, atrasado: totalAtrasadoMes, aFaturar: totalAFaturarMes, aPagar: aPagar\.total \}\)/);
    // FIN-10: o Painel financeiro usa a mesma função (o mesmo Saldo previsto nas duas telas)
    expect(ler("lib/financeiro-server.ts")).toMatch(/saldoPrevisto: saldoPrevisto\(\{ aReceber: contasAReceberMes, atrasado: 0, aFaturar: faturar\.valor, aPagar: totalAPagarMes \}\)/);
    expect(src).toMatch(/const podeVerPagar = pode\(session!\.user!\.permissoes, "financeiro", "visualizar", session!\.user!\.role\)/);
    expect(src).toMatch(/podeVerPagar \? aPagarPrevistoNoPeriodo\(empresaId, periodoMes\) : null/);
    // o status da conta a pagar é o mesmo da lista e da ficha
    expect(src).toMatch(/statusVisualPagar\(p\.status, p\.dataVencimento, agora\)/);
    // a lista de contas a pagar e a rota exigem a mesma permissão
    expect(ler("app/(dashboard)/financeiro/contas-pagar/page.tsx")).toMatch(/pode\(session!\.user!\.permissoes, "financeiro", "visualizar", session!\.user!\.role\)/);
    expect(ler("app/api/contas-pagar/route.ts")).toMatch(/exigirPermissao\("financeiro", "visualizar"\)/);
  });

  it("o servidor filtra o vencimento pelo período da casa (dia civil ou instante) e o card do painel usa o mesmo 'em aberto'", () => {
    const srv = ler("lib/financeiro/fluxo-caixa-server.ts");
    expect(srv).toMatch(/status: \{ in: \[\.\.\.STATUS_PAGAR_EM_ABERTO\] \}/);
    expect(srv).toMatch(/naFaixa\("dataVencimento"\)/);
    expect(srv).toMatch(/fornecedorDaConta\(c\)\.nome/);
    expect(ler("lib/financeiro-server.ts")).toMatch(/const naoPago: any\[\] = \[\.\.\.STATUS_PAGAR_EM_ABERTO\]/);
  });
});
