/**
 * Montar equipes no celular: o nome da equipe aparece inteiro. Antes ele dividia a linha com a contagem e três botões, num campo
 * de uma linha só, e ficava cortado ("Equipe Ciclo" no lugar de "Equipe Ciclo 390").
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const fonte = readFileSync(path.join(process.cwd(), "components/equipes/montador-equipes.tsx"), "utf8");
describe("Montar equipes: o nome inteiro", () => {
  it("o campo quebra a linha, cresce com o texto e, no celular, tem a linha só para ele", () => {
    expect(fonte).toMatch(/<textarea value=\{e\.nome\}/);
    expect(fonte).toMatch(/aria-hidden className="invisible[^"]*whitespace-pre-wrap[^"]*">\{e\.nome/);
    expect(fonte).toContain("flex max-sm:flex-wrap items-center");
    expect(fonte).toContain("max-sm:basis-[calc(100%-1.5rem)]");
  });
  it("o nome continua de uma linha só: Enter não entra e a quebra colada vira espaço", () => {
    expect(fonte).toContain('ev.key === "Enter"');
    expect(fonte).toContain('.replace(/\\s*\\n\\s*/g, " ")');
  });
});
