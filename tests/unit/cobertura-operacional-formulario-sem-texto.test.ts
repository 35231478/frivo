/**
 * COBERTURA DO OPERACIONAL — VO-13: o Salvar do formulário novo com a pergunta em branco.
 * A pergunta sem texto é descartada ao salvar (como sempre). Antes, com uma pergunta na tela e sem texto,
 * o erro dizia "Adicione pelo menos uma pergunta.", e a pergunta estava lá. Agora pede o texto.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { erroSemPerguntas } from "@/lib/formularios/perguntas";

describe("VO-13 — erro do formulário sem pergunta com texto", () => {
  it("sem nenhuma pergunta: pede para adicionar", () => {
    expect(erroSemPerguntas([])).toBe("Adicione pelo menos uma pergunta.");
  });

  it("uma pergunta em branco: pede o texto dela", () => {
    expect(erroSemPerguntas([{ label: "" }])).toBe("Escreva o texto da pergunta.");
    expect(erroSemPerguntas([{ label: "   " }])).toBe("Escreva o texto da pergunta.");
  });

  it("várias, todas em branco: pede o texto de pelo menos uma", () => {
    expect(erroSemPerguntas([{ label: "" }, { label: " " }])).toBe("Escreva o texto de pelo menos uma pergunta.");
  });

  it("com ao menos uma pergunta escrita, salva (as em branco são descartadas, como antes)", () => {
    expect(erroSemPerguntas([{ label: "" }, { label: "Filtro limpo?" }])).toBeNull();
  });

  it("a tela usa a regra", () => {
    const tela = readFileSync("components/config/telas/formularios.tsx", "utf8");
    expect(tela).toContain("erroSemPerguntas(campos)");
    expect(tela).not.toContain('setErro("Adicione pelo menos uma pergunta.")');
  });
});
