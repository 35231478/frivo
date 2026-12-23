/**
 * O nome do cliente (e da empresa) na tela sai de nomeExibido (lib/clientes/nome-exibido): o fantasia ou, sem ele, a
 * razão social. `x.nomeFantasia ?? x.nome` não serve: o cadastro antigo gravou "" no fantasia, "" não é nulo, e a lista,
 * o documento e o e-mail saíam sem nome. Este teste barra a volta do padrão; não tem contagem tolerada.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { nomeExibido } from "@/lib/clientes/nome-exibido";

const RAIZ = path.resolve(__dirname, "../..");
/** `a.nomeFantasia ?? a.nome` (com ?., !, em mais de uma linha) e `nomeFantasia ?? nome`; `nomeFantasia ?? ""` (campo de formulário) pode */
const PADRAO = /\bnomeFantasia\s*\?\?\s*(?:[A-Za-z_$][\w$]*(?:\?\.|!\.|\.))*nome\b/g;

function arquivos(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? arquivos(p) : /\.tsx?$/.test(e.name) ? [p] : [];
  });
}

describe("nome exibido", () => {
  it("fantasia; em branco, só com espaço ou sem fantasia: a razão social", () => {
    expect(nomeExibido({ nome: "Razão Ltda", nomeFantasia: "Loja" })).toBe("Loja");
    for (const nomeFantasia of ["", "  ", null, undefined]) expect(nomeExibido({ nome: "Razão Ltda", nomeFantasia })).toBe("Razão Ltda");
  });

  it("o padrão pega as variações e deixa o valor inicial de campo", () => {
    const pega = (s: string) => (s.match(PADRAO) ?? []).length;
    expect(pega("c.nomeFantasia ?? c.nome")).toBe(1);
    expect(pega("x.cliente?.nomeFantasia ?? x.cliente?.nome ?? \"\"")).toBe(1);
    expect(pega("os.cliente.nomeFantasia\n    ?? os.cliente.nome")).toBe(1);
    expect(pega("nomeFantasia ?? nome")).toBe(1);
    expect(pega("nomeFantasia: c.nomeFantasia ?? \"\"")).toBe(0);
  });

  it("nenhum `nomeFantasia ?? nome` em app, components e lib: usar nomeExibido", () => {
    const achados = ["app", "components", "lib"].flatMap((d) => arquivos(path.join(RAIZ, d))).flatMap((p) => {
      const s = fs.readFileSync(p, "utf8");
      return [...s.matchAll(PADRAO)].map((m) => `${path.relative(RAIZ, p)}:${s.slice(0, m.index).split("\n").length}`);
    });
    expect(achados).toEqual([]);
  });
});
