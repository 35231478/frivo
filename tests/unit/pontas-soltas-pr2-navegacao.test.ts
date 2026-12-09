/**
 * Pontas soltas do escritório (05/12), PR 2, navegação e casca: regras e estrutura.
 *  - N3: os itens "Contas a receber" e "Fluxo de caixa" do menu pedem a mesma ação que a página exige;
 *  - N8: os indicadores do painel inicial abrem a lista com o filtro do número, e a lista lê esse filtro.
 * (N5, N6 e N10 na tela: pontas-soltas-pr2-navegacao-ui.test.ts)
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BlocoEquipamentos, BlocoFinanceiro, BlocoFrota, destinosFinanceiro } from "@/components/dashboard/blocos";
import { condCardPeriodoReceber, condStatusVisualReceber, whereListaReceber } from "@/lib/listas/filtros";
import { faixaDiaCivil, lerPeriodo } from "@/lib/periodo";
import { hojeDiaCivil } from "@/lib/fuso";
import { lerFiltros } from "@/lib/equipamento-listagem";
import { lerFiltrosVeiculos, whereAviso } from "@/lib/veiculo-listagem";

const RAIZ = path.resolve(__dirname, "../..");
const fonte = (rel: string) => readFileSync(path.join(RAIZ, rel), "utf8");
/** "?a=1&b=2" → { a: "1", b: "2" } (como o searchParams da página chega) */
const params = (href: string) => Object.fromEntries(new URL(href, "http://x").searchParams.entries()) as Record<string, string>;
const hrefs = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));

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

  it("Contas a receber: Faturado no mês, A receber, Vencidos e Próximos 7 dias", () => {
    const d = destinosFinanceiro(AGORA);
    expect(d).toEqual({
      faturadoMes: "/financeiro/contas-receber?card=TOTAL",
      aReceber: "/financeiro/contas-receber?status=VENCIDO,VENCE_HOJE,A_VENCER&periodo=todos",
      vencidos: "/financeiro/contas-receber?card=VENCIDO&periodo=todos",
      proximos7: "/financeiro/contas-receber?de=2026-12-05&ate=2026-12-12&status=VENCE_HOJE,A_VENCER",
    });
    // A lista lê cada um: o card, o período e os chips de status (lib/listas/filtros › whereListaReceber)
    const where = (href: string) => {
      const sp = params(href);
      const periodo = lerPeriodo(sp, AGORA, { permitirTodos: true });
      return { periodo, json: JSON.stringify(whereListaReceber("e1", sp, periodo, AGORA)) };
    };
    const fat = where(d.faturadoMes);
    expect(fat.periodo.tipo).toBe("mes");
    expect(fat.json).toContain(JSON.stringify(condCardPeriodoReceber("TOTAL", AGORA)));
    const venc = where(d.vencidos);
    expect(venc.periodo.tipo).toBe("todos");
    expect(venc.json).toContain(JSON.stringify(condCardPeriodoReceber("VENCIDO", AGORA)));
    const aberto = where(d.aReceber);
    expect(aberto.periodo.tipo).toBe("todos");
    for (const s of ["VENCIDO", "VENCE_HOJE", "A_VENCER"]) expect(aberto.json).toContain(JSON.stringify(condStatusVisualReceber(s, AGORA)));
    // Próximos 7 dias: a mesma janela do número (lib/dashboard/dados: de hoje até hoje + 8, exclusivo)
    const prox = where(d.proximos7);
    expect(prox.periodo.tipo).toBe("intervalo");
    expect(faixaDiaCivil(prox.periodo)).toEqual({ gte: hojeDiaCivil(AGORA), lt: hojeDiaCivil(AGORA, 8) });
    expect(prox.json).toContain(JSON.stringify(condStatusVisualReceber("VENCE_HOJE", AGORA)));
  });

  it("o bloco Financeiro usa esses destinos", () => {
    const html = renderToStaticMarkup(createElement(BlocoFinanceiro, {
      d: { faturadoMes: 1000, recebidoMes: 500, aReceber: { valor: 300, quantidade: 2 }, vencidos: { valor: 100, quantidade: 1, clientes: 1 }, proximos7: { valor: 50, quantidade: 1 } },
    }));
    const d = destinosFinanceiro();
    expect(hrefs(html)).toEqual(expect.arrayContaining([d.faturadoMes, d.aReceber, d.vencidos, d.proximos7]));
  });

  it("Equipamentos: Garantia vencendo abre a lista com o filtro de garantia", () => {
    const html = renderToStaticMarkup(createElement(BlocoEquipamentos, { d: { total: 10, garantiaVencendo: 2, garantiaVigente: 5, semQr: 1, foraDaFaixa: null } as any }));
    const href = hrefs(html).find((h) => h.startsWith("/equipamentos?"));
    expect(href).toBe("/equipamentos?garantia=vencendo");
    expect(lerFiltros(params(href!)).garantia).toBe("vencendo");
  });

  it("Garantia vencendo: a mesma janela no painel e na lista (antes 60 dias num, 30 no outro)", async () => {
    const { DIAS_AVISO_GARANTIA } = await import("@/lib/equipamento-garantia");
    const html = renderToStaticMarkup(createElement(BlocoEquipamentos, { d: { total: 10, garantiaVencendo: 2, garantiaVigente: 5, semQr: 1, foraDaFaixa: null } as any }));
    expect(html).toContain(`nos próximos ${DIAS_AVISO_GARANTIA} dias`);
    const { readFileSync } = await import("node:fs");
    const dados = readFileSync(new URL("../../lib/dashboard/dados.ts", import.meta.url), "utf8");
    // GER-05: a janela é a da empresa (prazosAvisoDaEmpresa), a mesma da lista; o padrão de fábrica segue 30
    expect(dados).toContain("hojeDiaCivil(agora, prazos.garantiaEquipamento)");
    expect(dados).not.toMatch(/garantiaAte: \{ gte: hoje, lte: em60 \}/);
    const lista = readFileSync(new URL("../../app/(dashboard)/equipamentos/page.tsx", import.meta.url), "utf8");
    expect(lista).toContain(`prazoAviso("garantiaEquipamento", config?.garantiaEquipamentoAvisoDias)`);
  });

  it("Frota: Em manutenção, Documentos vencendo (regra do sino) e Revisões chegando", () => {
    const frota = (documentosVencendo: number, documentoVencendoVeiculoId: string | null) => hrefs(renderToStaticMarkup(createElement(BlocoFrota, {
      d: { checklistPendente: 0, checklistsComAlertas: 0, checklistAlertaId: null, checklistAlertaVeiculoId: null, checklistNaoVaiUsar: 0, documentosVencendo, documentoVencendoVeiculoId, veiculosManutencao: 1, revisaoChegando: 2, diasAvisoVeiculo: 45 },
    })));
    // Os dias de aviso da empresa (PR 6, VE-18): o detalhe dos dois números
    expect(renderToStaticMarkup(createElement(BlocoFrota, {
      d: { checklistPendente: 0, checklistsComAlertas: 0, checklistAlertaId: null, checklistAlertaVeiculoId: null, checklistNaoVaiUsar: 0, documentosVencendo: 1, documentoVencendoVeiculoId: null, veiculosManutencao: 0, revisaoChegando: 0, diasAvisoVeiculo: 45 },
    }))).toContain("próximos 45 dias");
    const varios = frota(3, null);
    expect(varios).toEqual(expect.arrayContaining(["/veiculos?status=manutencao", "/veiculos?aviso=documentos&status=todos", "/veiculos?aviso=revisao_proxima&status=todos"]));
    expect(frota(1, "v9")).toContain("/veiculos/v9/editar?aba=documentos");
    // A lista da frota lê cada filtro (lib/veiculo-listagem)
    expect(lerFiltrosVeiculos(params("/veiculos?status=manutencao")).status).toBe("manutencao");
    expect(lerFiltrosVeiculos(params("/veiculos?aviso=documentos&status=todos"))).toMatchObject({ aviso: "documentos", status: "todos" });
    const rev = lerFiltrosVeiculos(params("/veiculos?aviso=revisao_proxima&status=todos"));
    expect(rev).toMatchObject({ aviso: "revisao_proxima", status: "todos" });
    expect(whereAviso(rev.aviso)).not.toBeNull();
  });
});
