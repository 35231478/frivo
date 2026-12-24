// @vitest-environment happy-dom
/**
 * VO-34 (varredura de 22/12): em 390, a ficha aberta já numa aba do fim (`?aba=historico`) deixava essa aba fora
 * da faixa rolável: Obra, OS e Contrato. A faixa agora rola sozinha, na horizontal, até a aba ativa.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { rolarAbaAtivaParaDentro } from "@/components/ui/aba-ativa-visivel";

/** Uma faixa de 390 de largura, rolável, com a aba ativa entre `esq` e `dir` (na tela) */
function faixa({ largura = 390, conteudo = 1100, esq, dir, scroll = 0 }: { largura?: number; conteudo?: number; esq: number; dir: number; scroll?: number }) {
  const nav = document.createElement("nav");
  const aba = document.createElement("button");
  aba.setAttribute("aria-selected", "true");
  nav.appendChild(aba);
  Object.defineProperty(nav, "scrollWidth", { value: conteudo });
  Object.defineProperty(nav, "clientWidth", { value: largura });
  nav.scrollLeft = scroll;
  nav.getBoundingClientRect = () => ({ left: 0, right: largura, top: 0, bottom: 40, width: largura, height: 40, x: 0, y: 0, toJSON() {} });
  aba.getBoundingClientRect = () => ({ left: esq, right: dir, top: 0, bottom: 40, width: dir - esq, height: 40, x: esq, y: 0, toJSON() {} });
  return nav;
}

describe("a aba ativa fica dentro da faixa (VO-34)", () => {
  it("aba à direita, fora da tela: a faixa rola até ela caber, com folga", () => {
    const nav = faixa({ esq: 900, dir: 1000 });
    rolarAbaAtivaParaDentro(nav);
    expect(nav.scrollLeft).toBe(1000 - 390 + 16);
  });

  it("aba à esquerda, escondida pela rolagem: a faixa volta até ela", () => {
    const nav = faixa({ esq: -120, dir: -20, scroll: 300 });
    rolarAbaAtivaParaDentro(nav);
    expect(nav.scrollLeft).toBe(300 - 120 - 16);
  });

  it("aba já visível: não mexe", () => {
    const nav = faixa({ esq: 100, dir: 200, scroll: 40 });
    rolarAbaAtivaParaDentro(nav);
    expect(nav.scrollLeft).toBe(40);
  });

  it("faixa sem rolagem lateral (1440 com poucas abas) ou sem aba ativa: não faz nada", () => {
    const larga = faixa({ largura: 1200, conteudo: 1200, esq: 900, dir: 1000 });
    rolarAbaAtivaParaDentro(larga);
    expect(larga.scrollLeft).toBe(0);
    expect(() => rolarAbaAtivaParaDentro(null)).not.toThrow();
  });

  it("vale também para as abas de link (aria-current)", () => {
    const nav = faixa({ esq: 900, dir: 1000 });
    nav.firstElementChild!.removeAttribute("aria-selected");
    nav.firstElementChild!.setAttribute("aria-current", "page");
    rolarAbaAtivaParaDentro(nav);
    expect(nav.scrollLeft).toBe(626);
  });
});

describe("as faixas de abas das fichas usam a rolagem até a aba ativa", () => {
  const RAIZ = path.resolve(__dirname, "../..");
  const ler = (a: string) => fs.readFileSync(path.join(RAIZ, a), "utf8");

  it("Tabs e AbasLink (Obra, Ocorrências, Perfil, Financeiro): a faixa rolável tem a ref", () => {
    const src = ler("components/ui/tabs.tsx");
    expect(src.match(/<div ref=\{faixa\} className="border-b border-surface-border overflow-x-auto"/g)).toHaveLength(2);
  });

  it("OS", () => {
    expect(ler("components/os/os-detalhe.tsx")).toMatch(/<nav ref=\{faixaDeAbas\}[^>]*data-abas-os/);
  });

  it.each([
    "components/forms/cliente-form.tsx", "components/forms/veiculo-form.tsx", "components/forms/equipamento-form.tsx",
    "components/localizacoes/ficha-localizacao.tsx", "components/orcamento/painel-orcamento.tsx", "components/desempenho/comum.tsx",
  ])("34ª volta: %s", (arquivo) => {
    expect(ler(arquivo)).toMatch(/<(nav|div) ref=\{faixaDeAbas\}[^>]*overflow-x-auto/);
  });
});

describe("34ª volta: texto comprido sem espaço quebra dentro da caixa", () => {
  it("a regra vale para o sistema todo", () => {
    expect(fs.readFileSync(path.resolve(__dirname, "../../app/globals.css"), "utf8")).toMatch(/body \{ overflow-wrap: break-word; \}/);
  });
});
