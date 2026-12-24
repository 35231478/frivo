// @vitest-environment happy-dom
/**
 * O topo das páginas do financeiro como no Conta Azul (auditoria, linhas 687, 696 e 718): só o nome da tela, sem ícone
 * antes; os botões de Categorias e de Centros de custo na linha do título; a página da conta com um traço e sem o logo.
 */
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { afterEach, describe, expect, it } from "vitest";
import { AcoesDaPagina, LugarDasAcoes } from "@/components/ui/acoes-da-pagina";
import { PageHeader } from "@/components/ui/page-header";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ler = (p: string) => readFileSync(p, "utf8");
let raiz: Root | null = null;
async function montar(el: ReturnType<typeof h>) {
  document.body.innerHTML = "<div id='raiz'></div>";
  raiz = createRoot(document.getElementById("raiz")!);
  await act(async () => raiz!.render(el));
}
afterEach(async () => { await act(async () => raiz?.unmount()); raiz = null; });

describe("topo das páginas do financeiro", () => {
  it("sem ícone antes do título, nas listas e nos relatórios do financeiro e do estoque", () => {
    const telas = ["components/financeiro/extrato-view.tsx", "components/financeiro/competencia-view.tsx", "components/fiscal/notas-central.tsx",
      "components/fiscal/nfe-central.tsx", "components/historico/historico-view.tsx", "app/(dashboard)/financeiro/faturas/page.tsx"];
    for (const t of telas) expect(ler(t), t).not.toMatch(/bg-surface-alt rounded-lg[^\n]*\n\s*<h1/);
    const comIcone = execSync("grep -rlE '<CabecalhoRelatorio[^>]* icone=' components app || true").toString().trim().split("\n").sort();
    // Os do operacional seguem o Field
    expect(comIcone).toEqual(["components/contratos/relatorio-contratos-client.tsx", "components/relatorios-operacional/relatorios-client.tsx"]);
  });

  it("os botões da lista vão para a linha do título; sem noTopo, ficam na barra dela", async () => {
    const lista = (noTopo: boolean) => h("div", { id: "lista" }, h(AcoesDaPagina, { noTopo, children: h("button", { "data-novo": "" }, "Novo") }));
    await montar(h("div", null, h(PageHeader, { title: "Centros de custo", backHref: "/financeiro", actions: h(LugarDasAcoes) }), lista(true)));
    expect(document.querySelector("[data-acoes-cabecalho] [data-novo]")).not.toBeNull();
    expect(document.querySelector("#lista [data-novo]")).toBeNull();
    await act(async () => raiz!.unmount());
    await montar(lista(false));
    expect(document.querySelector("#lista [data-novo]")).not.toBeNull();
    expect(ler("app/(dashboard)/financeiro/categorias/page.tsx")).toContain("<PlanoCategorias noTopo");
    // Centros de custo: o cabeçalho padrão dos cadastros, com os botões na linha do título nas duas entradas
    for (const t of ["app/(dashboard)/financeiro/centros-custo/page.tsx", "components/config/telas/centros-custo.tsx"]) {
      expect(ler(t), t).toContain('<CentrosCustoTela titulo="Centros de custo"');
    }
  });

  it("a página da conta: Contas financeiras - nome da conta", () => {
    const topo = ler("components/financeiro/conta-financeira-topo.tsx");
    expect(topo).toMatch(/>Contas financeiras<\/Link>\s*<span[^>]*>-<\/span>\s*<span[^>]*title=\{conta\.nome\}/);
  });
});
