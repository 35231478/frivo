import { describe, expect, it } from "vitest";
import {
  MAX_PERSONALIZADOS, excluirPersonalizado, hrefDoFiltro, hrefInterno, lerPersonalizados, personalizadosSchema, personalizadosVisiveis,
  relatorioDoHref, renomearPersonalizado, resumoDosFiltros, salvarPersonalizado, type Personalizado,
} from "@/lib/financeiro/relatorios-personalizados";
import type { GrupoRelatorios } from "@/lib/financeiro/relatorios";

const grupos: GrupoRelatorios[] = [{
  id: "g", nome: "G", relatorios: [
    { id: "analise-centros", nome: "Análise por centro de custo", descricao: "", href: "/financeiro/relatorios/analise-centros", modo: "pagina" },
    { id: "lancamentos-centros", nome: "Lançamentos por centro", descricao: "", href: "/financeiro/relatorios/analise-centros?visao=lancamentos", modo: "pagina" },
    { id: "posicao", nome: "Posição de contas", descricao: "", href: "/financeiro/relatorios/posicao-contas", modo: "pagina" },
  ],
}];
const p = (id: string, nome: string, href: string): Personalizado => ({ id, nome, href, criadoEm: "2026-12-22T10:00:00.000Z" });

describe("relatórios personalizados", () => {
  it("só guarda caminho do próprio Frivo", () => {
    expect(hrefInterno("/financeiro/relatorios/posicao-contas?mes=2026-03")).toBe(true);
    expect(hrefInterno("https://outro.site/x")).toBe(false);
    expect(hrefInterno("//outro.site/x")).toBe(false);
    expect(hrefInterno("/\\outro.site")).toBe(false);
    expect(hrefInterno("javascript:alert(1)")).toBe(false);
    expect(personalizadosSchema.safeParse({ itens: [p("abcd-1", "X", "https://a.b")] }).success).toBe(false);
  });

  it("tira a página e o formato do endereço guardado", () => {
    expect(hrefDoFiltro("/financeiro/relatorios/posicao-contas", "?mes=2026-03&pagina=3&por=100&tipo=fornecedores&formato=pdf"))
      .toBe("/financeiro/relatorios/posicao-contas?mes=2026-03&tipo=fornecedores");
    expect(hrefDoFiltro("/financeiro/relatorios/posicao-contas", "")).toBe("/financeiro/relatorios/posicao-contas");
  });

  it("ler descarta o torto e o repetido", () => {
    const r = lerPersonalizados({ itens: [p("abcd-1", "A", "/financeiro/x"), p("abcd-1", "B", "/financeiro/y"), { id: "x" }, p("abcd-2", "C", "http://a")] });
    expect(r.itens.map((i) => i.nome)).toEqual(["A"]);
    expect(lerPersonalizados(null).itens).toEqual([]);
    expect(lerPersonalizados({ itens: "x" }).itens).toEqual([]);
  });

  it("salvar com o mesmo nome troca os filtros; editar e excluir", () => {
    const agora = new Date("2026-12-22T12:00:00Z");
    let l = salvarPersonalizado([], { nome: " Março ", href: "/financeiro/relatorios/posicao-contas?mes=2026-03" }, "abcd-1", agora);
    l = salvarPersonalizado(l, { nome: "março", href: "/financeiro/relatorios/posicao-contas?mes=2026-04" }, "abcd-2", agora);
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ id: "abcd-1", nome: "março", href: "/financeiro/relatorios/posicao-contas?mes=2026-04" });
    l = salvarPersonalizado(l, { nome: "Outro", href: "/financeiro/relatorios/posicao-contas" }, "abcd-3", agora);
    expect(renomearPersonalizado(l, "abcd-3", " Novo ")[1].nome).toBe("Novo");
    expect(excluirPersonalizado(l, "abcd-1").map((x) => x.id)).toEqual(["abcd-3"]);
    const cheio = Array.from({ length: MAX_PERSONALIZADOS }, (_, i) => p(`abcd-${i}`, `N${i}`, "/financeiro/x"));
    expect(salvarPersonalizado(cheio, { nome: "Mais", href: "/financeiro/x" }, "abcd-z", agora)).toHaveLength(MAX_PERSONALIZADOS);
  });

  it("acha o relatório de origem, o mais específico, e esconde o que a pessoa não vê", () => {
    expect(relatorioDoHref(grupos, "/financeiro/relatorios/analise-centros?mes=2026-03")?.id).toBe("analise-centros");
    expect(relatorioDoHref(grupos, "/financeiro/relatorios/analise-centros?visao=lancamentos&centro=x")?.id).toBe("lancamentos-centros");
    expect(relatorioDoHref(grupos, "/financeiro/relatorios/vendas-clientes")).toBeNull();
    const vis = personalizadosVisiveis(grupos, [p("abcd-1", "A", "/financeiro/relatorios/posicao-contas?mes=2026-03&tipo=fornecedores"), p("abcd-2", "B", "/financeiro/relatorios/margem")]);
    expect(vis.map((v) => [v.nome, v.relatorio, v.resumo])).toEqual([["A", "Posição de contas", "Período: mar/2026 · mais 1 filtro"]]);
    // a "visao" do endereço do catálogo não conta como filtro
    expect(personalizadosVisiveis(grupos, [p("abcd-3", "L", "/financeiro/relatorios/analise-centros?visao=lancamentos&mes=2026-03")])[0].resumo).toBe("Período: mar/2026");
  });

  it("resume o período e os filtros", () => {
    expect(resumoDosFiltros("/x?mes=2026-03&tipo=fornecedores&cliente=abc")).toBe("Período: mar/2026 · mais 2 filtros");
    expect(resumoDosFiltros("/x?mes=2026-03&tipo=servico", ["tipo"])).toBe("Período: mar/2026");
    expect(resumoDosFiltros("/x?de=2026-01-01&ate=2026-06-30&centro=a&situacao=b")).toBe("Período: 01/01/2026 a 30/06/2026 · mais 2 filtros");
    expect(resumoDosFiltros("/x?periodo=ano&ref=2025-01-01")).toBe("Período: 2025");
    expect(resumoDosFiltros("/x?periodo=12m")).toBe("Período: os últimos 12 meses");
    expect(resumoDosFiltros("/x")).toBe("Período padrão do relatório");
  });
});
