import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Vocabulário único (docs/vocabulario.md, aprovado em 07/12/2026), grupo Clientes: o lugar do cliente é "Local"
 * (não Endereços, Unidade nem Local de atendimento); "Endereço" fica só como o campo de rua (o endereço principal,
 * de cobrança). E o "pedido do cliente" da tela é o "pedido de compra" (anotação do Edione).
 * Lê só o texto que a pessoa vê: comentários ficam de fora. Os PRs seguintes do grupo (lista e locais) entram aqui.
 */
const ARQUIVOS = [
  "components/forms/cliente-form.tsx",
  "components/clientes/ficha-cliente.tsx",
  "lib/clientes/ficha.ts",
  "app/api/clientes/route.ts",
];

/** O arquivo sem comentários de bloco e de linha (o vocabulário vale para o texto da tela) */
function semComentarios(caminho: string) {
  return readFileSync(join(process.cwd(), caminho), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .split("\n").map((l) => l.replace(/^\s*\/\/.*$/, "").replace(/\s\/\/\s.*$/, "")).join("\n");
}

const PROIBIDOS: [RegExp, string][] = [
  [/[Ll]oca(l|is) de atendimento/, "Local"],
  [/label: "Endereços"/, "Locais"],
  [/Exige pedido do cliente/, "Exige pedido de compra"],
  [/\bna unidade\b|\bUma unidade\b/, "local"],
];

describe("vocabulário único nas telas de Clientes", () => {
  for (const arquivo of ARQUIVOS) {
    it(`${arquivo} usa os termos de docs/vocabulario.md`, () => {
      const texto = semComentarios(arquivo);
      for (const [antigo, novo] of PROIBIDOS) {
        expect(texto, `"${antigo.source}" deve ser "${novo}"`).not.toMatch(antigo);
      }
    });
  }

  it("o endereço principal (de cobrança) continua \"Endereço\": é o campo de rua, não o local", () => {
    const form = semComentarios("components/forms/cliente-form.tsx");
    expect(form).toContain('title="Endereço principal"');
    expect(form).toContain('label: "Locais"');
  });
});
