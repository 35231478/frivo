import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { temReguaContaAzul } from "@/lib/layout/largura-conteudo";

/** A régua do Conta Azul (docs/financeiro/regua-conta-azul.md): onde vale e onde não pode chegar */
const FOLHAS = ["listas", "formularios", "janelas", "celular"];
const folha = (n: string) => readFileSync(`app/regua/${n}.css`, "utf8");

describe("Régua do Conta Azul", () => {
  it("vale no financeiro, nas vendas, nas compras, no estoque e nos cadastros", () => {
    for (const r of ["financeiro/extrato", "financeiro/relatorios/dre", "orcamentos", "orcamentos/novo", "compras", "estoque/produtos", "servicos", "clientes"])
      expect(temReguaContaAzul(r.split("/")), r).toBe(true);
  });

  it("fica fora do operacional, que segue o Field, e das configurações", () => {
    for (const r of ["os", "equipamentos", "veiculos", "colaboradores", "contratos", "agenda", "dashboard", "configuracoes/empresa"])
      expect(temReguaContaAzul(r.split("/")), r).toBe(false);
    expect(temReguaContaAzul([])).toBe(false);
  });

  it("o conteúdo leva a marca e as quatro folhas entram depois do globals.css", () => {
    expect(readFileSync("components/layout/largura-conteudo.tsx", "utf8")).toContain("data-regua=");
    const layout = readFileSync("app/layout.tsx", "utf8");
    const geral = layout.indexOf("./globals.css");
    for (const n of FOLHAS) expect(layout.indexOf(`./regua/${n}.css`), n).toBeGreaterThan(geral);
  });

  it("toda regra das folhas depende da marca e de uma largura de tela: o papel e o operacional não mudam", () => {
    for (const n of FOLHAS) {
      const css = folha(n).replace(/\/\*[\s\S]*?\*\//g, "");
      for (const m of css.matchAll(/@media ([^{]+)\{/g)) expect(m[1], n).toMatch(/^screen and \((min|max)-width: \d+px\)/);
      const seletores = css.replace(/@media [^{]+\{/g, "").split("{").slice(0, -1).map((b) => b.split("}").pop()!.trim()).filter(Boolean);
      for (const s of seletores) expect(s, n).toMatch(/\[data-regua(="conta-azul")?\]/);
    }
  });

  it("a janela aberta de dentro da barra, do topo ou da linha não herda a altura do botão da lista", () => {
    const css = folha("listas").replace(/\/\*[\s\S]*?\*\//g, "");
    const regras = [...css.matchAll(/([^{}]+)\{([^{}]*height: var\(--regua-botao\)[^{}]*)\}/g)];
    expect(regras).toHaveLength(3);
    for (const [, s] of regras) for (const j of ["data-modal", "data-gaveta", "data-confirmacao"]) expect(s).toContain(`[${j}] *`);
  });
});
