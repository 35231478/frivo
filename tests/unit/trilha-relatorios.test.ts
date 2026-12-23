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
      // "Inadimplentes" é o nome da tela (como no Conta Azul), igual ao segmento e sem acento a perder
      if (seg !== "inadimplentes") expect(ultimo.label, seg).not.toBe(cru);
      expect(ultimo.label, seg).not.toMatch(/-/);
    }
  });
});
