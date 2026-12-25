// @vitest-environment happy-dom
/**
 * Fluxo e extrato, F6: o fluxo de caixa mensal num DOM de verdade (happy-dom).
 *  - doze meses e o total do ano, cada um com Previsto e Realizado; "Realizado" mostra uma coluna só;
 *  - os totais de recebimentos e pagamentos abrem as categorias (um a um ou Expandir tudo);
 *  - trocar o ano, o Mostrar ou o centro de custo já recarrega; o valor abre os lançamentos; o par Diário | Mensal leva o filtro de conta;
 *  - passar o mouse num mês mostra os números.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarFluxoMensal } from "@/lib/financeiro/fluxo-mensal";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/financeiro/fluxo-caixa", useSearchParams: () => new URLSearchParams() }));

let caixa: HTMLDivElement; let root: Root;
beforeEach(() => { nav.push.mockClear(); });
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; });

const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); };

const f = montarFluxoMensal({
  ano: 2026, saldoAnterior: 1000, categorias: [{ id: "srv", nome: "Serviços", cor: "#000", ativo: true }],
  realizados: [{ dia: "2026-01-10", tipo: "ENTRADA", valor: 500, origem: "RECEBIMENTO", categoriaId: "srv" }],
  previstos: [{ dia: "2026-01-15", tipo: "ENTRADA", valor: 700, categoriaId: "srv" }, { dia: "2026-02-10", tipo: "SAIDA", valor: 60, categoriaId: null }],
});
const props = {
  ano: 2026, ver: "ambos", meses: f.meses, total: f.total,
  gruposRecebimento: f.gruposRecebimento, gruposPagamento: f.gruposPagamento,
  contas: [{ id: "inter", nome: "Inter PJ" }], escolhidas: ["inter"], contasParam: "inter", mesDoDiario: "2026-12",
  filtroDaCategoria: { Serviços: "srv", "Juros recebidos": "jur", "Sem categoria": "sem" }, podeReceber: false, podePagar: false,
  centros: null, opcoesCentro: [{ valor: "cc-a", rotulo: "Obras" }, { valor: "cc-b", rotulo: "Frota" }],
};

async function montar(extra: Record<string, unknown> = {}) {
  const { FluxoMensalView } = await import("@/components/financeiro/fluxo-mensal-view");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(FluxoMensalView, { ...props, ...extra } as any)); });
}

describe("F6: a tela do fluxo mensal", () => {
  it("doze meses e o total, com Previsto e Realizado; as linhas na ordem", async () => {
    await montar();
    expect(txt($("h1"))).toBe("Fluxo de caixa mensal");
    expect($$("[data-coluna-mes]").map(txt)).toEqual([...["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"].map((m) => `${m}/2026`), "Total 2026"]);
    expect($$("[data-linha-mensal]").map((e) => e.getAttribute("data-linha-mensal"))).toEqual(["saldoAnterior", "recebimentos", "saldoInicial", "pagamentos", "transferenciasEntrada", "transferenciasSaida", "saldoFinal"]);
    const jan = $$('[data-linha-mensal="recebimentos"] [data-mes="2026-01"]').map(txt);
    expect(jan).toEqual(["700,00", "500,00"]);
    expect(txt($('[data-linha-mensal="pagamentos"] [data-mes="2026-02"][data-lado="previsto"]'))).toBe("-60,00");
    expect(txt($('[data-linha-mensal="saldoFinal"] [data-mes="total"][data-lado="realizado"]'))).toBe("1.500,00");
  });

  it("Realizado mostra uma coluna por mês", async () => {
    await montar({ ver: "realizado" });
    expect($$('[data-linha-mensal="recebimentos"] [data-mes="2026-01"]').map(txt)).toEqual(["500,00"]);
    expect($$("[data-legenda] span").map(txt).filter(Boolean)).toEqual(["Recebimentos realizados", "Pagamentos realizados", "Saldo realizado"]);
  });

  it("os totais abrem as categorias; Expandir tudo e Recolher tudo", async () => {
    await montar();
    expect($("[data-categoria-mensal]")).toBeNull();
    await clicar($('[data-abrir-grupo="recebimentos"]'));
    expect($$("[data-categoria-mensal]").map((e) => e.getAttribute("data-categoria-mensal"))).toEqual(["Serviços"]);
    await clicar($('[data-expandir-tudo="fechado"]'));
    expect($$("[data-categoria-mensal]").map((e) => `${e.getAttribute("data-grupo")}:${e.getAttribute("data-categoria-mensal")}`)).toEqual(["recebimentos:Serviços", "pagamentos:Sem categoria"]);
    await clicar($('[data-expandir-tudo="aberto"]'));
    expect($("[data-categoria-mensal]")).toBeNull();
  });

  it("com o plano de categorias: Total › grupo (3.01…, em ordem de código, com a soma) › categoria; Expandir tudo abre os grupos", async () => {
    const plano = [
      { id: "g2", nome: "Outras receitas", cor: "#000", grupo: true, tipo: "RECEITA", codigo: "3.02", ativo: true },
      { id: "g1", nome: "Receitas de serviços", cor: "#000", grupo: true, tipo: "RECEITA", codigo: "3.01", ativo: true },
      { id: "srv", nome: "Serviços", cor: "#000", grupoId: "g1", tipo: "RECEITA", ativo: true },
      { id: "jur", nome: "Juros recebidos", cor: "#000", grupoId: "g2", tipo: "RECEITA", ativo: true },
    ];
    const g = montarFluxoMensal({
      ano: 2026, saldoAnterior: 0, categorias: plano,
      realizados: [{ dia: "2026-01-10", tipo: "ENTRADA", valor: 500, origem: "RECEBIMENTO", categoriaId: "srv" }],
      previstos: [{ dia: "2026-01-15", tipo: "ENTRADA", valor: 700, categoriaId: "srv" }, { dia: "2026-01-20", tipo: "ENTRADA", valor: 30, categoriaId: "jur" },
        { dia: "2026-02-10", tipo: "SAIDA", valor: 60, categoriaId: null }],
    });
    await montar({ meses: g.meses, total: g.total, gruposRecebimento: g.gruposRecebimento, gruposPagamento: g.gruposPagamento });
    await clicar($('[data-abrir-grupo="recebimentos"]'));
    expect($$("[data-grupo-mensal]").map((e) => e.getAttribute("data-grupo-mensal"))).toEqual(["3.01 Receitas de serviços", "3.02 Outras receitas"]);
    expect($("[data-categoria-mensal]")).toBeNull();
    const jan = (sel: string, lado: string) => txt($(`${sel} [data-mes="2026-01"][data-lado="${lado}"]`));
    expect([jan('[data-grupo-mensal="3.01 Receitas de serviços"]', "previsto"), jan('[data-grupo-mensal="3.01 Receitas de serviços"]', "realizado")]).toEqual(["700,00", "500,00"]);
    await clicar($('[data-abrir-grupo-plano="3.01 Receitas de serviços"]'));
    expect($$("[data-categoria-mensal]").map((e) => e.getAttribute("data-categoria-mensal"))).toEqual(["Serviços"]);
    await clicar($('[data-expandir-tudo="fechado"]'));
    // Nos pagamentos nenhuma categoria tem grupo: as categorias direto, sem linha de grupo
    expect($$("[data-categoria-mensal]").map((e) => `${e.getAttribute("data-grupo")}:${e.getAttribute("data-categoria-mensal")}`))
      .toEqual(["recebimentos:Serviços", "recebimentos:Juros recebidos", "pagamentos:Sem categoria"]);
    expect($$('[data-grupo-mensal][data-grupo="pagamentos"]')).toEqual([]);
  });

  it("ano e Mostrar valem ao escolher, com a conta; Diário | Mensal leva a conta; Exportar em menu com os mesmos filtros", async () => {
    await montar();
    expect([...$$("[data-barra-fluxo] [data-seletor-contas] span")].map(txt)[0]).toBe("Filtrar por conta");
    await clicar($("[data-ano-anterior]"));
    expect(nav.push).toHaveBeenLastCalledWith("/financeiro/fluxo-caixa?visao=mensal&ano=2025&contas=inter");
    const ver = $<HTMLSelectElement>('[data-escolha="ver"]')!;
    await act(async () => { ver.value = "previsto"; ver.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(nav.push).toHaveBeenLastCalledWith("/financeiro/fluxo-caixa?visao=mensal&ano=2026&contas=inter&ver=previsto");
    expect($('[data-visao="diario"]')!.getAttribute("href")).toBe("/financeiro/fluxo-caixa?mes=2026-12&contas=inter");
    await clicar($("[data-exportar-relatorio]"));
    expect($$("[data-exportar]").map((e) => e.getAttribute("data-exportar"))).toEqual(["pdf", "xlsx", "csv"]);
    expect($('[data-exportar="pdf"]')!.getAttribute("href")).toBe("/api/financeiro/fluxo-caixa/exportar?visao=mensal&ano=2026&contas=inter&formato=pdf");
  });

  it("Diferença: mais uma coluna, o realizado menos o previsto; ela não abre lançamentos", async () => {
    await montar({ ver: "diferenca" });
    const jan = $$('[data-linha-mensal="recebimentos"] [data-mes="2026-01"]');
    expect(jan.map(txt)).toEqual(["700,00", "500,00", "-200,00"]);
    expect(jan.map((e) => !!e.querySelector("[data-abrir-valor], a"))).toEqual([true, true, false]);
  });

  it("com centro de custo: sem as linhas de saldo e com o resultado do mês; a pílula mostra o centro", async () => {
    await montar({ centros: ["cc-a"] });
    const linhas = $$("[data-linha-mensal]").map((e) => e.getAttribute("data-linha-mensal"));
    expect(linhas).toEqual(["recebimentos", "pagamentos", "resultado"]);
    expect(txt($('[data-chip="centros"] [data-chip-rotulo]'))).toBe("Obras");
    // Ao lado da conta, na barra do alto, como no Conta Azul (diferenças, linha 146)
    expect($("[data-seletor-contas]")!.nextElementSibling!.querySelector('[data-chip="centros"]') ?? $("[data-seletor-contas] + [data-chip]")).toBeTruthy();
  });

  it("sem a permissão da lista, clicar no previsto abre a gaveta dos lançamentos do mês, do lado e da linha; o saldo não abre", async () => {
    const busca = vi.fn(async () => new Response(JSON.stringify({ titulo: "Realizado: Serviços", periodo: "jan/2026", filtros: [], total: 500, linhas: [], links: [] })));
    vi.stubGlobal("fetch", busca);
    await montar();
    expect($('[data-linha-mensal="saldoFinal"] [data-abrir-valor]')).toBeNull();
    await clicar($('[data-linha-mensal="recebimentos"] [data-mes="2026-01"][data-lado="previsto"] [data-abrir-valor]'));
    const url = new URL(String((busca.mock.calls as unknown[][]).map((c) => c[0]).find((u) => String(u).includes("/lancamentos"))), "http://x");
    expect(url.pathname).toBe("/api/financeiro/fluxo-caixa/lancamentos");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ ano: "2026", mes: "2026-01", lado: "previsto", tipo: "recebimentos", contas: "inter" });
    vi.unstubAllGlobals();
  });

  it("como no Conta Azul, o valor é link: o realizado abre o Extrato; o previsto, Contas a receber ou a pagar", async () => {
    await montar({ podeReceber: true, podePagar: true });
    const href = (linha: string, lado: string) => $(`[data-linha-mensal="${linha}"] [data-mes="2026-01"][data-lado="${lado}"] a`)?.getAttribute("href");
    expect(href("recebimentos", "realizado")).toBe("/financeiro/extrato?mes=2026-01&card=RECEITAS_REALIZADAS&contas=inter");
    expect(href("recebimentos", "previsto")).toBe("/financeiro/contas-receber?periodo=todos&previsto=1&prevDe=2026-01-01&prevAte=2026-01-31&contas=inter");
    await clicar($('[data-abrir-grupo="recebimentos"]'));
    expect($('[data-categoria-mensal="Serviços"] [data-mes="total"][data-lado="realizado"] a')!.getAttribute("href")).toBe("/financeiro/extrato?de=2026-01-01&ate=2026-12-31&card=RECEITAS_REALIZADAS&categoria=srv&contas=inter");
    // O saldo continua sem link; sem a permissão da lista, o previsto abre a gaveta
    expect($('[data-linha-mensal="saldoFinal"] a')).toBeNull();
  });

  it("passar o mouse num mês mostra os números", async () => {
    await montar();
    const jan = $('[data-mes-grafico="2026-01"]')!;
    await act(async () => { jan.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })); });
    await act(async () => { (jan as HTMLElement).focus(); });
    expect(txt($('[data-detalhe-mes="2026-01"]'))).toMatch(/Recebimentos previstos\s?R\$\s?700,00.*Recebimentos realizados\s?R\$\s?500,00/);
  });
});
