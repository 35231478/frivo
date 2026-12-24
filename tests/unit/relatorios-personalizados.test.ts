import { describe, expect, it } from "vitest";
import { paramsDoCatalogo, relatorioDoHref, resumoDosFiltros, urlParaSalvar } from "@/lib/financeiro/relatorios-personalizados";
import type { GrupoRelatorios } from "@/lib/financeiro/relatorios";

const grupos: GrupoRelatorios[] = [{
  id: "g", nome: "G", relatorios: [
    { id: "analise-centros", nome: "Análise por centro de custo", descricao: "", href: "/financeiro/relatorios/analise-centros", modo: "pagina" },
    { id: "lancamentos-centros", nome: "Lançamentos por centro", descricao: "", href: "/financeiro/relatorios/analise-centros?visao=lancamentos", modo: "pagina" },
    { id: "posicao", nome: "Posição de contas", descricao: "", href: "/financeiro/relatorios/posicao-contas", modo: "pagina" },
    { id: "dre", nome: "DRE", descricao: "", href: "/financeiro/relatorios/dre?ano=2026", modo: "pagina" },
  ],
}];

describe("relatórios personalizados (Salvar filtros)", () => {
  it("o endereço salvo: sem a página nem o formato; com 'período atual', também sem o período", () => {
    const q = "?mes=2026-03&pagina=3&por=100&lado=pagar&formato=pdf";
    expect(urlParaSalvar("/financeiro/relatorios/posicao-contas", q, false)).toBe("/financeiro/relatorios/posicao-contas?mes=2026-03&lado=pagar");
    expect(urlParaSalvar("/financeiro/relatorios/posicao-contas", q, true)).toBe("/financeiro/relatorios/posicao-contas?lado=pagar&periodo=mes");
    // O atalho anda com o calendário: fica, sem a referência de quando foi aberto
    for (const a of ["todos", "12m", "30d", "semana"]) expect(urlParaSalvar("/x", `?periodo=${a}&ref=2025-01-01&lado=pagar`, true)).toBe(`/x?periodo=${a}&lado=pagar`);
    expect(urlParaSalvar("/x", "?de=2026-01-01&ate=2026-02-03", true)).toBe("/x");
    expect(urlParaSalvar("/financeiro/relatorios/posicao-contas", "", true)).toBe("/financeiro/relatorios/posicao-contas");
    // A data que vale na DRE (vencimento ou baixa) é filtro, e não a página da lista
    expect(urlParaSalvar("/financeiro/relatorios/dre", "ano=2026&filtro=vencimento&pessoa=A&pessoa=B", true)).toBe("/financeiro/relatorios/dre?filtro=vencimento&pessoa=A&pessoa=B");
  });

  it("acha o relatório de base pelo endereço, o mais específico", () => {
    expect(relatorioDoHref(grupos, "/financeiro/relatorios/analise-centros?mes=2026-03")?.id).toBe("analise-centros");
    expect(relatorioDoHref(grupos, "/financeiro/relatorios/analise-centros?visao=lancamentos&centro=x")?.id).toBe("lancamentos-centros");
    expect(relatorioDoHref(grupos, "/financeiro/relatorios/vendas-clientes")).toBeNull();
    // o período do endereço do catálogo (o ano da DRE) não identifica o relatório
    expect(relatorioDoHref(grupos, "/financeiro/relatorios/dre?centro=c1")?.id).toBe("dre");
    expect(relatorioDoHref(grupos, "/financeiro/relatorios/dre?ano=2024")?.id).toBe("dre");
    expect(relatorioDoHref(grupos, "https://outro.site/financeiro/relatorios/posicao-contas")).toBeNull();
  });

  it("resume o período e os filtros", () => {
    expect(resumoDosFiltros("/x?mes=2026-03&tipo=fornecedores&cliente=abc", false)).toBe("Período: mar/2026 · mais 2 filtros");
    expect(resumoDosFiltros("/x?mes=2026-03&tipo=servico", false, ["tipo"])).toBe("Período: mar/2026");
    expect(resumoDosFiltros("/x?de=2026-01-01&ate=2026-06-30&centro=a&situacao=b", false)).toBe("Período: 01/01/2026 a 30/06/2026 · mais 2 filtros");
    expect(resumoDosFiltros("/x?periodo=ano&ref=2025-01-01", false)).toBe("Período: 2025");
    expect(resumoDosFiltros("/x?periodo=12m", false)).toBe("Período: os últimos 12 meses");
    expect(resumoDosFiltros("/x?ano=2025", false)).toBe("Período: 2025");
    expect(resumoDosFiltros("/x", false)).toBe("Período padrão do relatório");
    expect(resumoDosFiltros("/x?lado=pagar", true)).toBe("Período: o atual · mais 1 filtro");
    expect(resumoDosFiltros("/x?periodo=todos&lado=pagar", true)).toBe("Período: todo o período · mais 1 filtro");
    // a "visao" do endereço do catálogo não conta como filtro
    const lanc = grupos[0].relatorios[1];
    expect(resumoDosFiltros("/financeiro/relatorios/analise-centros?visao=lancamentos&mes=2026-03", false, paramsDoCatalogo(lanc))).toBe("Período: mar/2026");
  });
});
