import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Varredura 16/12, IN-14: a (i) de Pendências diz como usar a tela, não como ela é feita por dentro.
describe("Pendências: texto de ajuda", () => {
  const fonte = readFileSync("app/(dashboard)/pendencias/page.tsx", "utf8");
  const ajuda = /const AJUDA = "([^"]+)"/.exec(fonte)?.[1] ?? "";

  it("explica o uso da tela", () => {
    expect(ajuda).toMatch(/ação hoje/);
    expect(ajuda).toMatch(/contas do dia/);
  });

  it("não fala do sino nem de como os números são montados", () => {
    expect(ajuda).not.toMatch(/sino|números/i);
  });
});
