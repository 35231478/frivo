/**
 * Pontas soltas do escritório (05/12), PR 2, navegação e casca: regras e estrutura.
 *  - N3: os itens "Contas a receber" e "Fluxo de caixa" do menu pedem a mesma ação que a página exige;
 *  - N8: os indicadores do painel inicial abrem a lista com o filtro do número, e a lista lê esse filtro.
 *    18/12 (Visão geral): os números de A receber / A pagar e o faturamento de cada mês; as listas da frota e dos
 *    equipamentos que o painel antigo abria seguem lendo os mesmos filtros.
 * (N5, N6 e N10 na tela: pontas-soltas-pr2-navegacao-ui.test.ts)
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { condCardPeriodoPagar, condCardPeriodoReceber, whereListaPagar, whereListaReceber } from "@/lib/listas/filtros";
import { lerPeriodo } from "@/lib/periodo";
import { lerFiltros } from "@/lib/equipamento-listagem";
import { lerFiltrosVeiculos, whereAviso } from "@/lib/veiculo-listagem";
import { FILTRO_PARTE, hrefFaturamentoMes, hrefPagar, hrefReceber } from "@/lib/dashboard/visao-geral";

const RAIZ = path.resolve(__dirname, "../..");
const fonte = (rel: string) => readFileSync(path.join(RAIZ, rel), "utf8");
/** "?a=1&b=2" → { a: "1", b: "2" } (como o searchParams da página chega) */
const params = (href: string) => Object.fromEntries(new URL(href, "http://x").searchParams.entries()) as Record<string, string>;

describe("N3: menu do Financeiro com a ação que a página exige", () => {
  const menu = fonte("components/layout/sidebar.tsx");
  it.each([
    ["/financeiro/contas-receber", "app/(dashboard)/financeiro/contas-receber/page.tsx"],
    ["/financeiro/fluxo-caixa", "app/(dashboard)/financeiro/fluxo-caixa/page.tsx"],
  ])("%s", (href, pagina) => {
    const exigida = fonte(pagina).match(/pode\([^)]*"financeiro", "(\w+)"/)?.[1];
    expect(exigida).toBeTruthy();
    expect(exigida).not.toBe("visualizar");
    const item = menu.split("\n").find((l) => l.includes(`href: "${href}"`));
    expect(item).toContain(`acao: "${exigida}"`);
  });
});

describe("N8: indicadores do painel inicial com o filtro que a lista aceita", () => {
  const AGORA = new Date("2026-12-05T15:00:00.000Z"); // 12:00 em Brasília

  it("A receber: Vencidos, Vencem hoje e Restante do mês abrem a lista no card que o número soma", () => {
    for (const parte of ["vencidos", "hoje", "restante"] as const) {
      const sp = params(hrefReceber(parte));
      const periodo = lerPeriodo(sp, AGORA, { permitirTodos: true });
      expect(JSON.stringify(whereListaReceber("e1", sp, periodo, AGORA)), parte).toContain(JSON.stringify(condCardPeriodoReceber(FILTRO_PARTE[parte].card!, AGORA)));
    }
    expect(lerPeriodo(params(hrefReceber("vencidos")), AGORA, { permitirTodos: true }).tipo).toBe("todos");
    expect(lerPeriodo(params(hrefReceber("restante")), AGORA, { permitirTodos: true }).tipo).toBe("mes");
  });

  it("A pagar: o mesmo, na lista de contas a pagar", () => {
    for (const parte of ["vencidos", "hoje", "restante"] as const) {
      const sp = params(hrefPagar(parte));
      const periodo = lerPeriodo(sp, AGORA, { permitirTodos: true });
      expect(JSON.stringify(whereListaPagar("e1", sp, periodo, AGORA)), parte).toContain(JSON.stringify(condCardPeriodoPagar(FILTRO_PARTE[parte].card!, AGORA)));
    }
  });

  it("Faturamento: cada mês abre o card Total do período naquele mês", () => {
    const sp = params(hrefFaturamentoMes("2026-07"));
    const periodo = lerPeriodo(sp, AGORA, { permitirTodos: true });
    expect(periodo.tipo).toBe("mes");
    expect(JSON.stringify(whereListaReceber("e1", sp, periodo, AGORA))).toContain(JSON.stringify(condCardPeriodoReceber("TOTAL", AGORA)));
  });

  it("as listas de equipamentos e da frota seguem lendo os filtros de aviso", () => {
    expect(lerFiltros(params("/equipamentos?garantia=vencendo")).garantia).toBe("vencendo");
    expect(lerFiltrosVeiculos(params("/veiculos?status=manutencao")).status).toBe("manutencao");
    expect(lerFiltrosVeiculos(params("/veiculos?aviso=documentos&status=todos"))).toMatchObject({ aviso: "documentos", status: "todos" });
    const rev = lerFiltrosVeiculos(params("/veiculos?aviso=revisao_proxima&status=todos"));
    expect(rev).toMatchObject({ aviso: "revisao_proxima", status: "todos" });
    expect(whereAviso(rev.aviso)).not.toBeNull();
  });
});
