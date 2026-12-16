/**
 * Varredura do Financeiro (16/12), seção 5: textos de Categorias.
 * - O exemplo do número do grupo segue o tipo (receita 3.01, despesa 4.01), como no plano padrão.
 * - A seção das operações automáticas de receita se chama "Receitas automáticas", ao lado de "Despesas automáticas".
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { OPERACOES_PADRAO } from "@/lib/financeiro/plano-categorias";

const ler = (p: string) => readFileSync(p, "utf8");

describe("Categorias: textos", () => {
  it("o exemplo do número do grupo depende do tipo", () => {
    const fonte = ler("components/financeiro/plano-categorias.tsx");
    expect(fonte).toContain('hint={f.tipo === "DESPESA" ? "Ex.: 4.01" : "Ex.: 3.01"}');
    expect(fonte).not.toContain('hint="Ex.: 3.01"');
  });
  it("a seção FRIVO só tem receitas e se chama Receitas automáticas", () => {
    expect(OPERACOES_PADRAO.filter((o) => o.secao === "FRIVO").every((o) => o.tipo === "RECEITA")).toBe(true);
    expect(OPERACOES_PADRAO.filter((o) => o.secao === "FRIVO_DESPESA").every((o) => o.tipo === "DESPESA")).toBe(true);
    const fonte = ler("components/financeiro/categorias-padrao.tsx");
    expect(fonte).toContain('titulo: "Receitas automáticas"');
    expect(fonte).not.toContain("Lançamentos automáticos");
  });
});
