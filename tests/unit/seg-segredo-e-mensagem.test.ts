/** SEGURANÇA ANTES DE VENDER (24/12): segredo de cabeçalho em tempo constante e falha do e-mail sem detalhe interno. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { segredoConfere, segredoDoCronConfere } from "@/lib/cron/segredo";

describe("segredo recebido em cabeçalho", () => {
  it("só o valor exato passa; sem segredo configurado ou sem cabeçalho, nega", () => {
    expect(segredoConfere("abc", "abc")).toBe(true);
    for (const [r, e] of [["abd", "abc"], ["abcd", "abc"], ["", "abc"], [null, "abc"], ["abc", ""], ["", ""], [null, undefined]] as const) expect(segredoConfere(r, e)).toBe(false);
    expect(segredoDoCronConfere("Bearer abc", "abc")).toBe(true);
    expect(segredoDoCronConfere("abc", "abc")).toBe(false);
    expect(segredoDoCronConfere("Bearer ", "")).toBe(false);
  });
  it("a rota do pedido do site usa a comparação em tempo constante", () => {
    const rota = readFileSync("app/api/publico/leads/route.ts", "utf8");
    expect(rota).toContain("segredoConfere(tokenRecebido, tokenEsperado)");
    expect(rota).not.toMatch(/tokenRecebido\s*[!=]==?\s*tokenEsperado/);
  });
  it("comentário ao cliente: a falha do e-mail volta como frase pronta, nunca com o texto do erro", () => {
    const rota = readFileSync("app/api/ordens/[id]/comentarios-externos/route.ts", "utf8");
    expect(rota).toContain('erro: "O e-mail não foi enviado. Tente de novo."');
    expect(rota).not.toMatch(/\.message\b/);
  });
});
