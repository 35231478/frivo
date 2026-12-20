/**
 * A barra de baixo no iPhone (PWA instalado, 393x852 pt). No app instalado com a barra de status translúcida, a área
 * de layout (innerHeight) pode terminar ~47 pt antes do fim físico da tela.
 * - HOTFIX 2 (06/12) descia as barras de baixo essa falta (--tec-fundo) além do fim da área de layout.
 * - app-08 (teste de campo 19/12, OS-4479): ali o sistema corta, e a barra aparecia pela metade, atrás de uma faixa
 *   cinza. Agora nada passa do fim da área do app (bottom: 0) e a falta só desconta a parte da área segura que já
 *   ficou fora dela (--area-segura-baixo), sem espaço vazio dobrado. Fora do app instalado do iPhone a falta é 0 e vale
 *   o env() do aparelho.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { areaSeguraBaixo, faltaNoFundo, LIMITE_FALTA_PX } from "@/lib/tecnico/fundo-da-tela";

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

  it("app-08: a barra fica inteira dentro da área do app (bottom: 0) e soma a área do indicador uma vez, com 8 px de margem", () => {
    const r = regra(".barra-app");
    expect(r).toContain("bottom: 0;");
    expect(r).not.toContain("tec-fundo");
    expect(r).toMatch(/padding: 8px 10px calc\(var\(--area-segura-baixo\) \+ 8px\);/);
    expect(r.match(/area-segura-baixo/g)).toHaveLength(1);
  });

  it("app-08: a área que rola tem a altura da área do app (nada passa do fim dela); topo e rodapé usam as variáveis", () => {
    expect(regra(".app-tecnico-rolagem")).toContain("height: 100dvh;");
    expect(css).not.toContain("tec-fundo");
    expect(regra(".safe-top")).toContain("var(--area-segura-topo)");
    expect(regra(".safe-bottom")).toContain("var(--area-segura-baixo)");
  });

  it("app-08: a falta desconta a área segura que já ficou fora da área do app (nunca negativo); sem falta, vale o env()", () => {
    expect(areaSeguraBaixo(47)).toBe("max(0px, calc(env(safe-area-inset-bottom, 0px) - 47px))");
    expect(areaSeguraBaixo(0)).toBeNull();
  });

  it("o app mede a falta junto com o topo e a barra, e de novo ao girar ou mudar o tamanho", () => {
    const app = fs.readFileSync(path.join(RAIZ, "components/tecnico/app-tecnico.tsx"), "utf8");
    expect(app).toContain("const segura = areaSeguraBaixo(faltaNoFundoAgora());");
    expect(app).toContain('raiz.style.setProperty("--area-segura-baixo", segura); else raiz.style.removeProperty("--area-segura-baixo");');
    expect(app).not.toContain("--tec-fundo");
    expect(app).toMatch(/addEventListener\("resize", medir\)/);
    expect(app).toMatch(/addEventListener\("orientationchange", medir\)/);
    expect(app).toMatch(/removeEventListener\("resize", medir\)/);
    expect(app).toMatch(/removeEventListener\("orientationchange", medir\)/);
  });
});
