/**
 * A trilha do topo nos Relatórios do Financeiro: todo relatório tem rótulo próprio, com acento
 * (o "Retencoes" cru saía porque faltava o segmento no ROTULOS_ROTA). Varre as páginas de
 * app/(dashboard)/financeiro/relatorios, então um relatório novo sem rótulo quebra aqui.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { gerarBreadcrumb } from "@/components/layout/header";

const PASTA = join(process.cwd(), "app/(dashboard)/financeiro/relatorios");
const relatorios = readdirSync(PASTA, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(PASTA, d.name, "page.tsx")))
  .map((d) => d.name);

describe("trilha dos Relatórios do Financeiro", () => {
  it("Retenções sai com acento", () => {
    expect(gerarBreadcrumb("/financeiro/relatorios/retencoes").map((i) => i.label)).toEqual(["Financeiro", "Relatórios", "Retenções"]);
  });

  it("todo relatório tem rótulo próprio, não o segmento cru da URL", () => {
    expect(relatorios.length).toBeGreaterThanOrEqual(5);
    for (const seg of relatorios) {
      const ultimo = gerarBreadcrumb(`/financeiro/relatorios/${seg}`).at(-1)!;
      const cru = seg.charAt(0).toUpperCase() + seg.slice(1);
      // "Inadimplentes" é o nome da tela e "Consulta" é a dos relatórios prontos: iguais ao segmento, sem acento a perder;
      // "Novo" é a criação do personalizado, como nos outros cadastros
      if (seg !== "inadimplentes" && seg !== "consulta" && seg !== "novo") expect(ultimo.label, seg).not.toBe(cru);
      expect(ultimo.label, seg).not.toMatch(/-/);
    }
  });
});
