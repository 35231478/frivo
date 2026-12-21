/**
 * G7 (teste de campo 19/12, iPhone): nas páginas que vão para o cliente, nada fica embaixo do relógio nem do
 * indicador de início. O navegador de teste não tem área segura: aqui a regra é conferida no código (e o print do PR
 * simula a área segura do iPhone).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ler = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const PAGINAS_DO_CLIENTE = ["relatorio", "r", "orcamento", "boleto", "medicao", "obra", "qr", "art", "pedido-compra", "admissao", "documentacao"];

describe("G7: área segura nas páginas do cliente", () => {
  it("a página desenha até a borda (viewport-fit=cover) e as variáveis da área segura existem", () => {
    expect(ler("app/layout.tsx")).toMatch(/viewportFit:\s*"cover"/);
    const css = ler("app/globals.css");
    expect(css).toContain("--area-segura-topo: env(safe-area-inset-top, 0px)");
    expect(css).toContain("--area-segura-baixo: env(safe-area-inset-bottom, 0px)");
  });

  it("o conteúdo começa depois do relógio e termina antes do indicador; a faixa do relógio é branca e fixa", () => {
    const c = ler("components/public/area-segura.tsx");
    expect(c).toMatch(/data-faixa-do-relogio[^>]*fixed inset-x-0 top-0[^>]*h-\[var\(--area-segura-topo\)\][^>]*bg-white/);
    expect(c).toMatch(/data-area-segura[^>]*pt-\[var\(--area-segura-topo\)\] pb-\[var\(--area-segura-baixo\)\]/);
    // no papel, sem faixa nem espaço
    expect(c).toContain("print:hidden");
    expect(c).toContain("print:p-0");
  });

  it.each(PAGINAS_DO_CLIENTE)("app/(publico)/%s usa a área segura", (d) => {
    expect(ler(`app/(publico)/${d}/layout.tsx`)).toContain("<AreaSeguraDoCliente>{children}</AreaSeguraDoCliente>");
  });
});
