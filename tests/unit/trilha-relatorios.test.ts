/**
 * A trilha do topo nos Relatórios do Financeiro: todo relatório tem rótulo próprio, com acento
 * (o "Retencoes" cru saía porque faltava o segmento no ROTULOS_ROTA). Varre as páginas de
 * app/(dashboard)/financeiro/relatorios, então um relatório novo sem rótulo quebra aqui.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { gerarBreadcrumb } from "@/components/layout/header";
import { TITULO_BAIXAS, TITULO_LADO_BAIXAS } from "@/lib/financeiro/baixas";
import { TITULO_CATEGORIAS_MES } from "@/lib/financeiro/categorias-mensal";
import { TITULO_RETENCOES } from "@/lib/financeiro/relatorio-retencoes";

const PASTA = join(process.cwd(), "app/(dashboard)/financeiro/relatorios");
const relatorios = readdirSync(PASTA, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(join(PASTA, d.name, "page.tsx")))
  .map((d) => d.name);

describe("trilha dos Relatórios do Financeiro", () => {
  const ultimo = (seg: string, nomes?: Map<string, string>) => gerarBreadcrumb(`/financeiro/relatorios/${seg}`, nomes).at(-1)!.label;

  it("o caminho usa o nome da tela: DRE, retenções e o gráfico por categoria (auditoria Conta Azul, linha 727)", () => {
    expect(ultimo("dre")).toBe("DRE Gerencial");
    expect(ultimo("retencoes")).toBe(TITULO_RETENCOES);
    expect(ultimo("categorias-mensal")).toBe(TITULO_CATEGORIAS_MES);
  });

  it("recebimentos e pagamentos são a mesma página: vale o nome do que está aberto", () => {
    for (const nome of Object.values(TITULO_LADO_BAIXAS)) expect(ultimo("baixas", new Map([["baixas", nome]]))).toBe(nome);
    expect(ultimo("baixas")).toBe(TITULO_BAIXAS);
    // Os outros rótulos fixos não mudam por um nome registrado
    expect(ultimo("dre", new Map([["dre", "Outro"]]))).toBe("DRE Gerencial");
    expect(readFileSync(join(PASTA, "baixas/page.tsx"), "utf8")).toContain('<NomeNaTrilha id="baixas" nome={TITULO_LADO_BAIXAS[b.lado]} />');
    // Compras, estoque e os montados: cada endereço com vários relatórios diz o nome do que está aberto
    for (const seg of ["compras-categorias", "consulta"]) {
      expect(readFileSync(join(PASTA, seg, "page.tsx"), "utf8")).toContain(`<NomeNaTrilha id="${seg}" nome={`);
      expect(ultimo(seg, new Map([[seg, "Total de vendas por mês"]]))).toBe("Total de vendas por mês");
    }
    expect(gerarBreadcrumb("/estoque/relatorios/giro-abc", new Map([["giro-abc", "Giro de estoque"]])).at(-1)!.label).toBe("Giro de estoque");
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
