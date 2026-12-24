import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { recebimentoRecente } from "@/lib/financeiro/confirmacao-pagamento";

const RAIZ = path.resolve(__dirname, "../..");

describe("Confirmação de pagamento: uma porta só", () => {
  it("nenhum outro arquivo manda o e-mail por fora do prazo e da trava das importadas", () => {
    const usos = execFileSync("grep", ["-rlE", "enviarConfirmacaoPagamento|\"CONFIRMACAO_PAGAMENTO\"", "lib", "app"], { cwd: RAIZ, encoding: "utf8" }).trim().split("\n").sort();
    expect(usos).toEqual(["lib/email-templates.ts", "lib/email.ts", "lib/financeiro/confirmacao-pagamento.ts"]);
  });

  it("até 5 dias atrás, pelo dia de Brasília", () => {
    const agora = new Date("2027-01-08T02:00:00Z"); // 07/01, 23h em Brasília
    const dia = (d: string) => new Date(`${d}T00:00:00Z`);
    expect(["2027-01-07", "2027-01-02", "2027-01-01", "2026-09-10"].map((d) => recebimentoRecente(dia(d), agora))).toEqual([true, true, false, false]);
    expect(recebimentoRecente(null, agora)).toBe(false);
  });
});
