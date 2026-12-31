/**
 * O estilo da página não é refeito inteiro a cada peça que entra (app/globals.css). Um :has na raiz (html, :root) ou um :has
 * sem etiqueta, com "qualquer filho" no fim, marca a página toda: cada aviso, menu ou janela que abria refazia o estilo de
 * tudo, três vezes por abertura, e no celular isso era metade do trabalho.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const css = readFileSync("app/globals.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const seletores = [...css.matchAll(/([^{};]+)\{/g)].flatMap((m) => m[1].split(/,(?![^(]*\))/)).map((s) => s.trim().replace(/\s+/g, " ")).filter((s) => s.includes(":has("));

describe("globals.css sem :has que refaz a página inteira", () => {
  it("há regras com :has para conferir", () => expect(seletores.length).toBeGreaterThan(20));
  it("nenhum :has na raiz, nem :has sem etiqueta na frente", () => {
    expect(seletores.filter((s) => /^(html|:root)[^ ]*:has\(/.test(s) || /(^| )(\*)?:has\(/.test(s) && !/\[data-grupo-colunas\] > :has\(textarea\)/.test(s))).toEqual([]);
  });
  it("nenhum :has com \"qualquer filho\" como alvo", () => {
    expect(seletores.filter((s) => /:has\(.*\) [>~+]? ?(\*|:not\([^)]*\)|:last-child|:first-child)+$/.test(s))).toEqual([]);
  });
});
