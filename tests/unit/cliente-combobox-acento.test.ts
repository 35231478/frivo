// @vitest-environment happy-dom
/**
 * Anotação do Edione (16/12): em Nova receita "o filtro de busca não funciona". A busca de cliente diferenciava
 * acento: "clinica" não achava "Clínica Vitta" e "hotel ipe" não achava "Hotel Ipê Real".
 */
import { describe, expect, it } from "vitest";
import { semAcento } from "@/components/ui/cliente-combobox";

describe("busca de cliente sem acento", () => {
  it("tira acento e caixa dos dois lados", () => {
    expect(semAcento("Clínica Vitta")).toBe("clinica vitta");
    expect(semAcento("Hotel Ipê Real").includes(semAcento("hotel ipe"))).toBe(true);
    expect(semAcento("Condomínio Bosque dos Ipês").includes(semAcento("IPÊS"))).toBe(true);
    expect(semAcento("Ação & Cia")).toBe("acao & cia");
  });
});
