import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PainelDaLista } from "@/components/listagem/painel-lista";

const ler = (f: string) => readFileSync(path.resolve(__dirname, "../..", f), "utf8");

describe("Três defeitos antigos", () => {
  it("painel da lista: o aviso solto (Contratos, vigência vencida) tem respiro e não volta a aparecer no papel", () => {
    const html = renderToStaticMarkup(createElement(PainelDaLista, null, createElement("button", { className: "print:hidden" }, "aviso"))).replace(/&amp;/g, "&").replace(/&gt;/g, ">");
    for (const c of ["[&>button]:w-full", "[&>button]:px-3", "[&>button]:py-2", "[&>button]:text-left"]) expect(html).toContain(c);
    // Uma regra de exibição aqui venceria o print:hidden do próprio aviso
    expect(html).not.toMatch(/\[&>button\]:(block|flex|inline-block|inline-flex|grid)\b/);
    const lista = ler("components/contratos/contratos-lista-client.tsx");
    expect(lista.slice(lista.indexOf("<PainelDaLista>"), lista.indexOf("</PainelDaLista>"))).toMatch(/<button type="button"[^\n]*print:hidden[^\n]*data-ver-vencidos/);
  });

  it("obra, Ordens de serviço: o filtro de etapa não passa da largura da tela com nome longo", () => {
    expect(ler("components/projetos/projeto-os.tsx")).toMatch(/<div className="min-w-0 flex[^"]*">\s*<Select [^\n]*className="[^"]*\bw-auto\b[^"]*\bmax-w-full sm:max-w-sm" data-filtro-etapa/);
  });

  it("Fornecedores: a página recebe sempre as props, como o Next declara (sem valor padrão no parâmetro)", () => {
    expect(ler("app/(dashboard)/financeiro/fornecedores/page.tsx")).not.toMatch(/\}\s*=\s*\{\}\s*\)\s*\{/);
  });
});
