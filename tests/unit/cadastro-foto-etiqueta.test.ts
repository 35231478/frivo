import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Cadastro por foto: o botão do fim leva ao QR da ficha, onde se imprime a etiqueta (o adesivo).
 * "Etiqueta" é o adesivo e "QR Code" segue sendo o código (docs/vocabulario.md, decisão de 09/12/2026).
 */
describe("Cadastro por foto: etiqueta no botão final", () => {
  const fonte = readFileSync(join(process.cwd(), "components/equipamentos/cadastro-por-foto.tsx"), "utf8");

  it("o botão diz imprimir a etiqueta", () => {
    expect(fonte).toContain("Ver e imprimir a etiqueta");
    expect(fonte).not.toContain("Ver e imprimir o QR Code");
  });

  it("o código continua chamado QR Code", () => {
    expect(fonte).toContain("QR Code gerado:");
  });
});
