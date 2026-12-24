/**
 * Linha 734: a pesquisa que fica fora da barra de filtros tem a largura da casa no computador (no celular, a da tela),
 * e não a da página inteira.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const RAIZ = path.resolve(__dirname, "../..");
const SOLTAS = [
  "app/(dashboard)/financeiro/custo-pessoal/page.tsx", "components/veiculos/checklists-preenchidos.tsx", "components/config/checklist-templates-client.tsx",
  "components/config/telas/formularios.tsx", "components/financeiro/plano-categorias.tsx", "components/financeiro/contas-financeiras-view.tsx",
];

describe("a pesquisa solta não ocupa a largura da página", () => {
  it.each(SOLTAS)("%s", (f) => {
    const t = readFileSync(path.join(RAIZ, f), "utf8");
    // A largura vem da caixa em volta, da CaixaPesquisa (240 px, ou a do className), da LinhaPesquisa, que a usa, ou do cabeçalho da lista (larguraBusca)
    expect(t).toMatch(/<div className="[^"]*max-w-sm[^"]*"[^>]*>\s*<(BuscaSimplesUrl|CampoBusca) |<CaixaPesquisa[^>]*>\s*<CampoBusca |<LinhaPesquisa (rotulo="[^"]*" )?busca=\{<(BuscaSimplesUrl|CampoBusca) |larguraBusca="sm:w-64"[^>]*busca=\{<CampoBusca /);
  });
});
