/**
 * QA-58: imprimir a partir de uma tela do painel cortava o papel na 1ª folha e levava o menu inferior do celular junto.
 * A casca do painel (div h-screen overflow-hidden, a coluna overflow-hidden e o <main> com rolagem própria) segurava
 * o conteúdo na altura da janela; e o A4 é mais estreito que `lg`, então as barras "lg:hidden" do celular apareciam.
 * Contrato: no print a casca vira fluxo normal e as barras de navegação somem, em qualquer tela do painel.
 */
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const RAIZ = path.resolve(__dirname, "../..");
const ler = (f: string) => fs.readFileSync(path.join(RAIZ, f), "utf8");
const classesDe = (fonte: string, marca: string) => {
  const i = fonte.indexOf(marca);
  expect(i, marca).toBeGreaterThan(-1);
  return fonte.slice(i, fonte.indexOf('"', i + marca.length + 1) + 1);
};

describe("QA-58: a casca do painel na impressão", () => {
  const layout = ler("app/(dashboard)/layout.tsx");

  it("o contêiner de tela cheia, a coluna e o <main> soltam altura e rolagem", () => {
    for (const marca of ['className="flex h-screen overflow-hidden', 'className="flex flex-col flex-1 min-w-0 overflow-hidden', 'className="relative flex-1 overflow-y-auto']) {
      const c = classesDe(layout, marca);
      expect(c, marca).toContain("print:block");
      expect(c, marca).toContain("print:overflow-visible");
    }
    expect(classesDe(layout, 'className="flex h-screen overflow-hidden')).toContain("print:h-auto");
    expect(classesDe(layout, 'className="relative flex-1 overflow-y-auto')).toContain("print:h-auto");
  });

  it.each([
    ["components/layout/mobile-bottom-nav.tsx", 'aria-label="Navegação principal" className="'],
    ["components/layout/mobile-shell.tsx", '<div className="lg:hidden'],
    ["components/layout/header.tsx", '<header data-cabecalho className="'],
    ["components/layout/sidebar.tsx", '"flex flex-col bg-white text-ink border-r'],
    ["components/pwa/install-banner.tsx", '<div className="lg:hidden'],
    ["components/ui/pull-to-refresh.tsx", 'className="lg:hidden'],
  ])("%s não sai no papel", (arquivo, marca) => {
    expect(classesDe(ler(arquivo), marca)).toContain("print:hidden");
  });

  it("o fundo do papel é branco", () => {
    expect(ler("app/globals.css")).toMatch(/@media print \{\s*html, body \{ background-color: theme\("colors\.surface\.DEFAULT"\) !important; \}/);
  });
});
