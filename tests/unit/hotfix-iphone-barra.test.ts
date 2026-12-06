/**
 * HOTFIX 2 DO IPHONE (PWA instalado, 393x852 pt): entre a barra de navegação e o fim da tela sobrava uma faixa vazia
 * de ~85 pt, onde só cabia a área do indicador de início (~34 pt). O CSS já somava a área segura uma vez só; a faixa
 * vinha do iOS no app instalado com a barra de status translúcida: a janela (innerHeight) termina ~47 pt antes do fim
 * físico da tela, e tudo o que é "fixed; bottom: 0" para ali. A correção mede o que falta (--tec-fundo) e desce as
 * barras de baixo até o fim real; fora do app instalado do iPhone a falta é 0 e nada muda.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { faltaNoFundo, LIMITE_FALTA_PX } from "@/lib/tecnico/fundo-da-tela";

const RAIZ = path.resolve(__dirname, "../..");
const css = fs.readFileSync(path.join(RAIZ, "app/globals.css"), "utf8");
/** A regra cujo seletor abre a linha (não um "html[...] .x {" de outra regra) */
const regra = (seletor: string) => {
  const m = new RegExp(`^\\s*${seletor.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`, "m").exec(css);
  expect(m).not.toBeNull();
  return m![1];
};

const IPHONE = { larguraTela: 393, alturaTela: 852 };

describe("o que falta no fim da tela (app instalado do iPhone)", () => {
  it("no app instalado com a janela curta: a diferença até o fim físico da tela", () => {
    expect(faltaNoFundo({ standalone: true, alturaJanela: 805, larguraJanela: 393, ...IPHONE })).toBe(47);
  });

  it("janela do tamanho da tela (iOS sem o defeito): 0", () => {
    expect(faltaNoFundo({ standalone: true, alturaJanela: 852, larguraJanela: 393, ...IPHONE })).toBe(0);
  });

  it("no navegador (não instalado) nada muda, mesmo com a janela curta pelas barras do Safari", () => {
    expect(faltaNoFundo({ standalone: false, alturaJanela: 660, larguraJanela: 393, ...IPHONE })).toBe(0);
  });

  it("deitado: compara com o lado menor da tela", () => {
    expect(faltaNoFundo({ standalone: true, alturaJanela: 373, larguraJanela: 852, ...IPHONE })).toBe(20);
    expect(faltaNoFundo({ standalone: true, alturaJanela: 393, larguraJanela: 852, ...IPHONE })).toBe(0);
  });

  it("diferenças absurdas (teclado aberto, tela dividida) ou janela sem medida são ignoradas", () => {
    expect(faltaNoFundo({ standalone: true, alturaJanela: 852 - LIMITE_FALTA_PX - 1, larguraJanela: 393, ...IPHONE })).toBe(0);
    expect(faltaNoFundo({ standalone: true, alturaJanela: 852 - LIMITE_FALTA_PX, larguraJanela: 393, ...IPHONE })).toBe(LIMITE_FALTA_PX);
    expect(faltaNoFundo({ standalone: true, alturaJanela: 0, larguraJanela: 393, ...IPHONE })).toBe(0);
    expect(faltaNoFundo({ standalone: true, alturaJanela: 900, larguraJanela: 393, ...IPHONE })).toBe(0);
  });
});

describe("CSS: a área segura uma vez só, numa variável que o teste pode simular", () => {
  it("as variáveis da área segura valem o env() do aparelho por padrão", () => {
    const raiz = regra(":root");
    expect(raiz).toContain("--area-segura-topo: env(safe-area-inset-top, 0px);");
    expect(raiz).toContain("--area-segura-baixo: env(safe-area-inset-bottom, 0px);");
  });

  it("a barra de navegação desce até o fim real e soma a área do indicador uma vez, com 8 px de margem", () => {
    const r = regra(".barra-app");
    expect(r).toContain("bottom: calc(-1 * var(--tec-fundo, 0px));");
    expect(r).toMatch(/padding: 8px 10px calc\(var\(--area-segura-baixo\) \+ 8px\);/);
    expect(r.match(/area-segura-baixo/g)).toHaveLength(1);
  });

  it("a área que rola vai até o fim real; topo e rodapé usam as variáveis", () => {
    expect(regra(".app-tecnico-rolagem")).toContain("height: calc(100dvh + var(--tec-fundo, 0px));");
    expect(regra(".safe-top")).toContain("var(--area-segura-topo)");
    expect(regra(".safe-bottom")).toContain("var(--area-segura-baixo)");
  });

  it("o app mede a falta junto com o topo e a barra, e de novo ao girar ou mudar o tamanho", () => {
    const app = fs.readFileSync(path.join(RAIZ, "components/tecnico/app-tecnico.tsx"), "utf8");
    expect(app).toContain('raiz.style.setProperty("--tec-fundo", `${faltaNoFundoAgora()}px`)');
    expect(app).toMatch(/addEventListener\("resize", medir\)/);
    expect(app).toMatch(/addEventListener\("orientationchange", medir\)/);
    expect(app).toMatch(/removeEventListener\("resize", medir\)/);
    expect(app).toMatch(/removeEventListener\("orientationchange", medir\)/);
  });
});
