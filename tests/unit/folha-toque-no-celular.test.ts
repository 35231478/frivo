/**
 * Folha do mês pelo celular: a caixa de marcar e os links da pessoa respondem em 44 px (medido em 17 px antes), e o rodapé
 * da prévia põe o total em cima e os dois botões lado a lado.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const previa = readFileSync("components/folha/previa-folha.tsx", "utf8"), pessoa = readFileSync("components/folha/pessoa-do-mes.tsx", "utf8"), css = readFileSync("app/globals.css", "utf8");

describe("a Folha no toque", () => {
  it("toda caixa de marcar da prévia fica dentro do rótulo com a área de 44 px", () => {
    expect(previa.match(/type="checkbox"/g)).toHaveLength(2);
    expect(previa.match(/<label className=\{ALVO_CAIXA\}>\s*<input type="checkbox"/g)).toHaveLength(2);
    expect(previa).toMatch(/ALVO_CAIXA = "[^"]*max-md:p-3 max-md:-m-3"/);
    expect(css).toContain("label.max-md\\:p-3.max-md\\:-m-3 { padding: 0.875rem; margin: -0.875rem; }");
  });
  it("Dados da folha e Novo adiantamento usam a área invisível de 44 px", () => {
    expect(pessoa).toMatch(/const BOTAO = "alvo-44 /);
    for (const d of ["data-abrir-ficha", "data-novo-vale-da-pessoa"]) expect(pessoa).toMatch(new RegExp(`BOTAO[^>]*${d}`));
  });
  it("no celular, o total na linha de cima e os botões na de baixo", () => {
    expect(previa).toMatch(/max-md:contents">\s*<div className="text-right max-md:order-first [^"]*max-md:w-full/);
  });
});
