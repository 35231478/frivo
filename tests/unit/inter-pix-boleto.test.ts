/**
 * O Pix do boleto nas mensagens ao cliente (regras puras): o bloco do e-mail e a cobrança do WhatsApp.
 */
import { describe, expect, it } from "vitest";
import { blocoPixDoBoleto, TEMPLATES_PADRAO, VARIAVEIS_DISPONIVEIS, substituirVariaveisHtml } from "@/lib/email-templates";
import { mensagemCobranca } from "@/lib/financeiro/mensagem-cobranca";

describe("Pix do boleto nas mensagens", () => {
  it("e-mail: o bloco escapa o código; sem Pix, nada", () => {
    expect(blocoPixDoBoleto("0002<b>&")).toContain("0002&lt;b&gt;&amp;");
    expect(blocoPixDoBoleto(null)).toBe("");
    expect(blocoPixDoBoleto("  ")).toBe("");
  });

  it("e-mail: o modelo de fábrica do boleto traz {{pix_boleto}}, e ele entra como HTML", () => {
    expect(VARIAVEIS_DISPONIVEIS).toContain("pix_boleto");
    const modelo = TEMPLATES_PADRAO.find((t) => t.tipo === "BOLETO_EMITIDO")!;
    expect(modelo.corpo).toContain("{{pix_boleto}}");
    const html = substituirVariaveisHtml(modelo.corpo, { pix_boleto: blocoPixDoBoleto("PIX1"), linha_digitavel: "L" });
    expect(html).toContain("<p>Ou pague por Pix");
  });

  it("WhatsApp: com boleto, a linha digitável e o Pix do boleto; sem boleto, a chave da empresa", () => {
    const base = { cliente: "Hospital", descricao: "Manutenção", valor: "R$ 700,00", vencimento: "20/11/2026" };
    const m = mensagemCobranca({ ...base, linhaDigitavel: "0779", pixBoleto: "PIX1", pix: "chave@x" });
    expect(m).toContain("Linha digitável do boleto: 0779");
    expect(m).toContain("Ou pague por Pix (copia e cola): PIX1");
    expect(m).not.toContain("chave@x");
    expect(mensagemCobranca({ ...base, pixBoleto: "PIX1", pix: "chave@x" })).toContain("Chave PIX: chave@x");
  });
});
