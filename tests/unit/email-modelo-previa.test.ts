/**
 * Prévia dos modelos de e-mail (prova de 22/12, linha 35): o assunto aparece resolvido acima da prévia, e o exemplo do
 * prazo segue o texto do envio (textoPrazo: "em 3 dias"). Com "vence em 3 dias" no exemplo, o lembrete saía
 * "cobrança vence vence em 3 dias" na prévia, diferente do e-mail que o cliente recebe.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { TEMPLATES_PADRAO, substituirVariaveis, textoPrazo } from "@/lib/email-templates";
import { AMOSTRA_EMAIL, amostraDoModelo } from "@/lib/email-variaveis";

describe("prévia dos modelos de e-mail", () => {
  it("o exemplo do prazo é o mesmo texto do envio", () => {
    expect(AMOSTRA_EMAIL.prazo_vencimento).toBe(textoPrazo(3));
  });

  it("o lembrete de vencimento sai inteiro na prévia, assunto e corpo", () => {
    const t = TEMPLATES_PADRAO.find((x) => x.tipo === "LEMBRETE_VENCIMENTO")!;
    const amostra = amostraDoModelo(t.tipo);
    expect(substituirVariaveis(t.assunto, amostra)).toBe("Lembrete: cobrança vence em 3 dias — Sua Empresa");
    expect(substituirVariaveis(t.corpo, amostra)).toContain("vence <strong>em 3 dias</strong>");
  });

  it("o editor mostra o assunto resolvido acima da prévia", () => {
    const src = readFileSync("components/config/email-templates-client.tsx", "utf8");
    expect(src).toContain("data-previa-assunto");
    expect(src).toMatch(/substituirVariaveis\(assunto, amostra\)/);
  });
});
