// @vitest-environment happy-dom
/**
 * Barra enxuta das listas (padrão da casa) num DOM de verdade:
 *  - seletor de período compacto: ‹ › andam a unidade do atalho; o menu tem os 8 atalhos na ordem;
 *    "Todo o período" só onde a tela permite e some as setas; "Período personalizado" abre de/até + Aplicar;
 *    só mês (competência) não tem menu;
 *  - BarraFiltros: painel "Mais filtros" fechado por padrão, contador dos ativos, "Limpar filtros" zera os
 *    filtros do painel e a busca (o período fica) e desliga quando não há nada a limpar; extras à direita.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { lerPeriodo } from "@/lib/periodo";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ qs: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/lista", useSearchParams: () => new URLSearchParams(nav.qs),
}));

let root: Root;
let caixa: HTMLDivElement;
const navegar = vi.fn();
const AGORA = new Date("2026-11-04T01:30:00.000Z"); // terça 03/11/2026 em Brasília
beforeEach(() => { navegar.mockClear(); nav.qs = ""; vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(AGORA); });
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.useRealTimers(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const ultimo = () => navegar.mock.calls.at(-1)?.[0];

async function montar(el: ReactNode) {
  if (root) { act(() => root.unmount()); caixa.remove(); } // vários "montar" no mesmo teste: um de cada vez
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(el); });
  await esperar();
}
async function barraPeriodo(sp: Record<string, string>, props: Record<string, unknown> = {}) {
  const { BarraPeriodo } = await import("@/components/listagem/periodo-cards"); const { periodoTela } = await import("@/lib/periodo");
  const p = lerPeriodo(sp, AGORA, { permitirTodos: true, padrao: (props.padrao as "mes" | "todos") ?? "mes" });
  await montar(createElement(BarraPeriodo, { periodo: periodoTela(p), navegar, permitirTodos: true, ...props } as any));
}
const LIMPO = { mes: null, de: null, ate: null, periodo: null, ref: null };

describe("seletor de período", () => {
  it("este mês: rótulo + atalho; ‹ › trocam o mês (o atual sai da URL); o menu tem os 8 atalhos na ordem e marca o atual", async () => {
    await barraPeriodo({});
    expect(txt($("[data-mes-rotulo]"))).toBe("Novembro de 2026");
    expect($("[data-periodo-menu]")!.getAttribute("data-periodo-atalho")).toBe("Este mês");
    await clicar($("[data-mes-anterior]"));
    expect(ultimo()).toEqual({ ...LIMPO, mes: "2026-10" });
    expect($("[data-periodo-opcoes]")).toBeNull(); // fechado
    await clicar($("[data-periodo-menu]"));
    expect($$("[data-periodo-opcao]").map((b) => txt(b))).toEqual(["Hoje", "Esta semana", "Este mês", "Este ano", "Últimos 30 dias", "Últimos 12 meses", "Todo o período", "Período personalizado"]);
    expect($("[data-periodo-opcao=mes]")!.closest("[role=option]")!.getAttribute("aria-selected")).toBe("true");
    await clicar($("[data-periodo-opcao=semana]"));
    expect(ultimo()).toEqual({ ...LIMPO, periodo: "semana" });
    expect($("[data-periodo-opcoes]")).toBeNull(); // escolher fecha
  });

  it("mês navegado avisa no title; hoje/semana/ano andam a unidade certa pelas setas", async () => {
    await barraPeriodo({ mes: "2026-09" });
    expect($("[data-periodo-menu]")!.getAttribute("data-periodo-atalho")).toBe("Este mês (navegado)");
    await barraPeriodo({ periodo: "hoje" });
    expect(txt($("[data-mes-rotulo]"))).toBe("Hoje, 03/11/2026");
    await clicar($("[data-mes-seguinte]"));
    expect(ultimo()).toEqual({ ...LIMPO, periodo: "hoje", ref: "2026-11-04" });
    await barraPeriodo({ periodo: "semana", ref: "2026-10-26" });
    expect(txt($("[data-mes-rotulo]"))).toBe("26/10/2026 a 01/11/2026");
    await clicar($("[data-mes-seguinte]"));
    expect(ultimo()).toEqual({ ...LIMPO, periodo: "semana", ref: null }); // voltou à semana de hoje
    await barraPeriodo({ periodo: "ano" });
    await clicar($("[data-mes-anterior]"));
    expect(ultimo()).toEqual({ ...LIMPO, periodo: "ano", ref: "2025-01-01" });
  });

  it("todo o período: sem setas; o menu só mostra 'Todo o período' onde a tela permite", async () => {
    await barraPeriodo({ periodo: "todos" });
    expect(txt($("[data-mes-rotulo]"))).toBe("Todo o período");
    expect($<HTMLButtonElement>("[data-mes-anterior]")!.disabled).toBe(true);
    expect($<HTMLButtonElement>("[data-mes-seguinte]")!.disabled).toBe(true);
    await clicar($("[data-periodo-menu]"));
    expect($("[data-todo-periodo]")).not.toBeNull();
    await barraPeriodo({}, { permitirTodos: false });
    await clicar($("[data-periodo-menu]"));
    expect($("[data-todo-periodo]")).toBeNull();
    expect($$("[data-periodo-opcao]")).toHaveLength(7);
  });

  it("período personalizado: de/até dentro do menu, Aplicar só com uma data; intervalo fechado anda o próprio tamanho", async () => {
    await barraPeriodo({});
    await clicar($("[data-periodo-menu]"));
    await clicar($("[data-alternar-periodo]"));
    const campos = $$("[data-intervalo] [data-input-data]") as HTMLInputElement[];
    expect(campos).toHaveLength(2);
    expect($<HTMLButtonElement>("[data-aplicar-intervalo]")!.disabled).toBe(true);
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(campos[0], "01/11/2026");
      campos[0].dispatchEvent(new Event("input", { bubbles: true }));
      campos[0].dispatchEvent(new Event("blur", { bubbles: true }));
    });
    await esperar();
    await clicar($("[data-aplicar-intervalo]"));
    expect(ultimo()).toEqual({ ...LIMPO, de: "2026-11-01", ate: null });
    await barraPeriodo({ de: "2026-11-01", ate: "2026-11-10" });
    expect(txt($("[data-periodo-rotulo]"))).toBe("01/11/2026 a 10/11/2026");
    expect($("[data-periodo-menu]")!.getAttribute("data-periodo-atalho")).toBe("Período personalizado");
    await clicar($("[data-mes-seguinte]"));
    expect(ultimo()).toEqual({ ...LIMPO, de: "2026-11-11", ate: "2026-11-20" });
  });

  it("só mês (competência): setas e rótulo, sem menu; o rótulo é texto, e não um botão que não faz nada", async () => {
    await barraPeriodo({}, { somenteMes: true });
    expect(txt($("[data-mes-rotulo]"))).toBe("Novembro de 2026");
    expect($("[data-periodo-menu]")!.tagName).toBe("SPAN");
    expect($("[data-periodo-menu]")!.closest("button")).toBeNull();
    await clicar($("[data-periodo-menu]"));
    expect($("[data-periodo-opcoes]")).toBeNull();
    await clicar($("[data-mes-seguinte]"));
    expect(ultimo()).toEqual({ ...LIMPO, mes: "2026-12" });
  });
});

describe("BarraFiltros", () => {
  const FILTROS = [
    { id: "status", label: "Status", params: ["status"], render: () => createElement("select", { "data-filtro": "status" }) },
    { id: "clienteId", label: "Cliente", params: ["clienteId"], render: () => createElement("select", { "data-filtro": "clienteId" }) },
    { id: "valor", label: "Valor (de / até)", params: ["valorMin", "valorMax"], render: () => createElement("input", { "data-filtro": "valor" }) },
  ];
  async function barra(qs: string, filtros: unknown[] = FILTROS) {
    nav.qs = qs;
    const { BarraFiltros } = await import("@/components/listagem/barra-filtros");
    await montar(createElement(BarraFiltros, {
      periodo: createElement("span", { "data-slot-periodo": true }, "período"),
      busca: createElement("input", { "data-slot-busca": true, placeholder: "Pesquisar" }),
      filtros, paramBusca: "q", navegar,
      extras: createElement("button", { "data-slot-extra": true }, "Exportar"),
    } as any));
  }
  it("linha 1: período, busca com o rótulo, 'Mais filtros' e extras; linha 2: 'Limpar filtros' desligado sem nada a limpar; nenhum filtro à vista", async () => {
    await barra("");
    expect($("[data-slot-periodo]")).not.toBeNull();
    expect($("[data-slot-busca]")).not.toBeNull();
    expect(document.body.textContent).toContain("Pesquisar no período selecionado");
    expect($("[data-slot-extra]")).not.toBeNull();
    expect($("[data-painel-filtros]")).toBeNull();
    expect($("[data-filtros-ativos]")).toBeNull();
    expect($<HTMLButtonElement>("[data-limpar-filtros]")!.disabled).toBe(true);
  });
  it("enxuta (Contas a receber e a pagar): Limpar filtros na linha dos filtros, depois de Mais filtros; a linha de baixo só existe com etiqueta", async () => {
    const { BarraFiltros } = await import("@/components/listagem/barra-filtros");
    const montarEnxuta = (qs: string) => { nav.qs = qs; return montar(createElement(BarraFiltros, { compacto: true, enxuta: true, periodo: createElement("span", { "data-slot-periodo": true }), busca: createElement("input"), filtros: FILTROS, paramBusca: "q", navegar } as any)); };
    await montarEnxuta("");
    const linha = $("[data-barra-filtros]")!.firstElementChild!;
    expect(linha.contains($("[data-limpar-filtros]"))).toBe(true);
    expect($<HTMLButtonElement>("[data-limpar-filtros]")!.disabled).toBe(true);
    expect(linha.nextElementSibling!.classList.contains("hidden")).toBe(true);
    // Com filtro: a etiqueta embaixo, um botão só, que zera os filtros e a busca
    await montarEnxuta("status=ABERTO&q=gas");
    expect($("[data-etiqueta-filtro=status]")!.closest(".hidden")).toBeNull();
    expect($$("[data-limpar-filtros]")).toHaveLength(1);
    await clicar($("[data-limpar-filtros]"));
    expect(ultimo()).toEqual({ status: null, clienteId: null, valorMin: null, valorMax: null, q: null });
  });
  it("enxuta sem campo fixo (Extrato por competência, notas, compras): no celular a pesquisa divide a linha com Mais filtros", async () => {
    const { BarraFiltros } = await import("@/components/listagem/barra-filtros");
    const linhaCom = async (campos?: ReactNode) => {
      nav.qs = "";
      await montar(createElement(BarraFiltros, { enxuta: true, periodo: createElement("span"), busca: createElement("input"), campos, navegar, filtros: [] } as any));
      return $("[data-barra-filtros]")!.firstElementChild!.className;
    };
    expect(await linhaCom()).toContain("[data-busca-caixa]]:grow");
    expect(await linhaCom(createElement("span", { "data-seletor-contas": true }))).toContain("[data-busca-caixa]]:basis-full");
  });
  it("'Mais filtros' lista os NOMES; escolher um mostra o campo dele (com ×); o × tira o campo e zera o parâmetro", async () => {
    await barra("");
    await clicar($("[data-mais-filtros]"));
    expect($("[data-mais-filtros]")!.getAttribute("aria-expanded")).toBe("true");
    expect($$("[data-filtro-opcao]").map(txt)).toEqual(["Status", "Cliente", "Valor (de / até)"]);
    await clicar($("[data-filtro-opcao=clienteId]"));
    expect($("[data-menu-filtros]")).toBeNull(); // escolher fecha o menu
    expect($$("[data-filtro-caixa]").map((c) => c.getAttribute("data-filtro-caixa"))).toEqual(["clienteId"]);
    expect($("[data-filtro-caixa=clienteId] [data-filtro=clienteId]")).not.toBeNull();
    expect($<HTMLButtonElement>("[data-limpar-filtros]")!.disabled).toBe(false); // há um campo aberto para tirar
    await clicar($("[data-mais-filtros]"));
    expect(txt($("[data-filtro-opcao=clienteId]"))).toBe("Cliente"); // marcado como visível (✓)
    await clicar($("[data-filtro-opcao=clienteId]")); // escolher de novo não duplica
    expect($$("[data-filtro-caixa]")).toHaveLength(1);
    await clicar($("[data-fechar-filtro=clienteId]"));
    expect($("[data-painel-filtros]")).toBeNull();
    expect(navegar).not.toHaveBeenCalled(); // sem valor na URL, só fecha
  });
  it("filtros com valor na URL viram etiqueta; o botão conta os ativos (busca e período não contam); o nome abre o campo e o × zera os parâmetros dele", async () => {
    await barra("mes=2026-10&status=ABERTA&valorMin=10&q=hospital&pagina=3");
    expect($$("[data-etiqueta-filtro]").map((c) => c.getAttribute("data-etiqueta-filtro"))).toEqual(["status", "valor"]);
    expect($$("[data-filtro-caixa]")).toHaveLength(0);
    expect(txt($("[data-filtros-ativos]"))).toBe("2");
    await clicar($("[data-etiqueta-filtro=valor] button"));
    expect($$("[data-filtro-caixa][data-filtro-ativo]").map((c) => c.getAttribute("data-filtro-caixa"))).toEqual(["valor"]);
    await clicar($("[data-tirar-etiqueta=valor]"));
    expect(ultimo()).toEqual({ valorMin: null, valorMax: null });
    expect($$("[data-filtro-caixa]")).toHaveLength(0);
  });
  it("com um filtro só, ele fica à vista com o nome e vale na hora; o botão 'Mais filtros' não existe", async () => {
    await barra("", [{ id: "status", label: "Status", params: ["status"], render: () => createElement("button", { "data-escolher": true, onClick: () => navegar({ status: "ABERTA" }) }, "Todos") }]);
    expect($("[data-mais-filtros]")).toBeNull();
    expect(txt($("[data-filtro-unico=status] > span"))).toBe("Status");
    await clicar($("[data-escolher]"));
    expect(ultimo()).toEqual({ status: "ABERTA" });
  });
  it("'Limpar filtros' zera todos os filtros + a busca e deixa o período; só a busca ativa também libera; sem filtros não há 'Mais filtros'", async () => {
    await barra("mes=2026-10&status=ABERTA&clienteId=c1&q=hospital");
    await clicar($("[data-limpar-filtros]"));
    expect(ultimo()).toEqual({ status: null, clienteId: null, valorMin: null, valorMax: null, q: null });
    await barra("q=x", []);
    expect($("[data-mais-filtros]")).toBeNull();
    expect($<HTMLButtonElement>("[data-limpar-filtros]")!.disabled).toBe(false);
  });
});

describe("Pesquisar do financeiro e do comercial (auditoria, linhas 676 a 679)", () => {
  it("rótulo em cima, campo curto com a lupa num botão, e Limpar filtros na linha de baixo, também na barra enxuta", async () => {
    const { BarraFiltros } = await import("@/components/listagem/barra-filtros");
    const { CampoBusca } = await import("@/components/listagem/listagem-ui");
    const busca = createElement(CampoBusca, { valor: "", onChange: () => {}, placeholder: "Pesquisar", rotulo: "Pesquisar no período selecionado" });
    for (const compacto of [true, false]) {
      await montar(createElement(BarraFiltros, { compacto, periodo: createElement("span"), busca, navegar, filtros: [] } as any));
      const campo = $("[data-busca-caixa]")!;
      expect(txt(campo.querySelector("span"))).toBe("Pesquisar no período selecionado");
      expect(campo.className).toContain("sm:flex-none"); // não estica nem empurra os outros filtros
      expect(campo.querySelector("[data-botao-lupa]")).not.toBeNull();
      const limpar = $("[data-limpar-filtros]")!;
      expect(limpar.parentElement!.contains(campo)).toBe(false);
      expect(campo.compareDocumentPosition(limpar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    // Fora dessa barra (listas operacionais, como no Field) a lupa continua dentro do campo
    await montar(busca);
    expect($("[data-botao-lupa]")).toBeNull();
  });
});
