/**
 * Varredura (Contador): o link do WhatsApp. Sem telefone, abre o WhatsApp para escolher o contato; wa.me/55 (só o
 * DDI) dava "número de telefone inválido" no convite do contador. Com telefone, segue com o 55 quando falta o DDI.
 */
import { describe, expect, it } from "vitest";
import { whatsappLink } from "@/lib/utils";

describe("whatsappLink", () => {
  it("sem telefone: wa.me sem número, só a mensagem", () => {
    for (const t of [null, undefined, "", "  ", "()-"]) expect(whatsappLink(t, "Olá, tudo bem?")).toBe("https://wa.me/?text=Ol%C3%A1%2C%20tudo%20bem%3F");
  });
  it("com telefone: põe o 55 quando falta e mantém quando já vem", () => {
    expect(whatsappLink("(51) 99999-0000", "oi")).toBe("https://wa.me/5551999990000?text=oi");
    expect(whatsappLink("+55 51 99999-0000", "oi")).toBe("https://wa.me/5551999990000?text=oi");
  });
});
