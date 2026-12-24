/**
 * Robô de varredura, ROBO-04: o vencimento "2027-02-29" (não existe) passava calado e virava 01/03/2027.
 * Agora a conta a pagar e a receber recusam com mensagem; 29/02 de ano bissexto continua valendo.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { contaPagarSchema, contaPagarUpdateSchema, contaReceberUpdateSchema, diaDoCalendario, diaQueExiste, pagamentoContaPagarSchema } from "@/lib/validations";

const base = { descricao: "Robô", valorTotal: 10 };

describe("ROBO-04: data que não existe no calendário", () => {
  it("diaDoCalendario: só o dia que existe; o que não é AAAA-MM-DD segue como antes", () => {
    expect(diaDoCalendario("2028-02-29")).toBe(true);
    expect(diaDoCalendario("2027-02-28")).toBe(true);
    expect(diaDoCalendario("2027-12-31T03:00:00.000Z")).toBe(true);
    expect(diaDoCalendario("2027-02-29")).toBe(false);
    expect(diaDoCalendario("2027-04-31")).toBe(false);
    expect(diaDoCalendario("2027-13-01")).toBe(false);
    expect(diaDoCalendario("2027-00-10")).toBe(false);
    expect(diaDoCalendario("")).toBe(true);
  });

  it("conta a pagar: criar e editar recusam 29/02/2027 com a mensagem no campo", () => {
    const r = contaPagarSchema.safeParse({ ...base, dataVencimento: "2027-02-29" });
    expect(r.success).toBe(false);
    expect(r.error!.issues[0]).toMatchObject({ path: ["dataVencimento"], message: "Data de vencimento inválida. Confira o dia, o mês e o ano." });
    expect(contaPagarSchema.safeParse({ ...base, dataVencimento: "2028-02-29" }).success).toBe(true);
    expect(contaPagarSchema.safeParse({ ...base, dataVencimento: null }).success).toBe(true);
    expect(contaPagarSchema.safeParse({ ...base, dataVencimento: "2027-03-01", dataCompetencia: "2027-02-30" }).success).toBe(false);
    expect(contaPagarUpdateSchema.safeParse({ dataVencimento: "2027-02-29" }).success).toBe(false);
    expect(contaPagarUpdateSchema.safeParse({ dataVencimento: "2027-03-01" }).success).toBe(true);
  });

  it("conta a receber: editar recusa; a rota de criar usa a mesma conferência", () => {
    expect(contaReceberUpdateSchema.safeParse({ dataVencimento: "2027-02-29" }).success).toBe(false);
    expect(contaReceberUpdateSchema.safeParse({ dataCompetencia: "2026-11-31" }).success).toBe(false);
    expect(contaReceberUpdateSchema.safeParse({ dataVencimento: "2026-12-18" }).success).toBe(true);
    const rota = readFileSync("app/api/contas-receber/route.ts", "utf8");
    expect(rota).toMatch(/dataVencimento: z\.string\(\)\.refine\(diaDoCalendario, "Data de vencimento inválida. Confira o dia, o mês e o ano."\)/);
    expect(rota).toMatch(/dataCompetencia: z\.string\(\)\.regex\([^\n]*\.refine\(diaDoCalendario/);
  });

  it("VF-28: a data da baixa e da previsão só vale se o dia existe e se lê", () => {
    expect(diaQueExiste("2026-12-21")).toBe(true);
    expect(diaQueExiste("2028-02-29")).toBe(true);
    expect(diaQueExiste("2026-12-21T03:00:00.000Z")).toBe(true);
    for (const v of ["2026-02-30", "2027-02-29", "abc", "21/12/2026", "", "2026-12-21abc"]) expect(diaQueExiste(v), v).toBe(false);
    expect(pagamentoContaPagarSchema.safeParse({ valor: 10, dataPagamento: "2026-02-30" }).error?.issues[0]).toMatchObject({ path: ["dataPagamento"], message: "Data do pagamento inválida. Confira o dia, o mês e o ano." });
    expect(pagamentoContaPagarSchema.safeParse({ valor: 10, dataPagamento: "" }).error?.issues[0]?.message).toBe("Data é obrigatória");
    expect(pagamentoContaPagarSchema.safeParse({ valor: 10, dataPagamento: "2026-12-21" }).success).toBe(true);
    expect(contaReceberUpdateSchema.safeParse({ previsaoRecebimento: "2026-11-31" }).success).toBe(false);
    expect(contaReceberUpdateSchema.safeParse({ previsaoRecebimento: null }).success).toBe(true);
    expect(contaPagarUpdateSchema.safeParse({ previsaoPagamento: "2026-11-31" }).success).toBe(false);
    expect(contaPagarUpdateSchema.safeParse({ previsaoPagamento: "2026-11-30" }).success).toBe(true);
  });
});
