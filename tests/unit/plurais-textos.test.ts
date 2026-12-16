/**
 * Varredura 16/12 (seção 5): plural escrito, sem "(s)" nos textos do Financeiro e da importação.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { plural } from "@/lib/texto/plural";
import { rotuloSelecao } from "@/components/financeiro/contas-receber-view";

const ler = (f: string) => readFileSync(f, "utf8");

describe("plural", () => {
  it("1 no singular; 0 e mais no plural", () => {
    expect(plural(1, "conta", "contas")).toBe("1 conta");
    expect(plural(0, "conta", "contas")).toBe("0 contas");
    expect(plural(3, "conta", "contas")).toBe("3 contas");
  });
  it("seleção das listas de receber e pagar", () => {
    expect(rotuloSelecao(0)).toBe("0 registros selecionados");
    expect(rotuloSelecao(1)).toBe("1 registro selecionado");
    expect(rotuloSelecao(12)).toBe("12 registros selecionados");
  });
});

describe("sem (s) nos textos", () => {
  it.each([
    "components/financeiro/contas-receber-view.tsx",
    "components/financeiro/conciliacao/aba-pendentes.tsx",
    "components/cadastros/telas/centros-custo.tsx",
    "components/cadastros/telas/fornecedores.tsx",
    "components/importacao/importar-planilha.tsx",
  ])("%s", (f) => {
    expect(ler(f)).not.toMatch(/\b(registro|selecionado|conta|novo|atualiza\S*|linha|criado|atualizado|gravada)\((s|ões)\)/);
  });
  it("chave da importação sem parênteses dentro de parênteses", () => {
    expect(ler("lib/importacao/entidades.ts")).not.toMatch(/chaveDescricao: "[^"]*\(/);
  });
});
