// @vitest-environment happy-dom
/**
 * Decisões 05/12 (PR B), a tela num DOM de verdade (happy-dom), API simulada:
 *  - D6: as abas do Fluxo de caixa são links (a aba fica na URL, com o mês escolhido); a aba aberta marcada;
 *  - D13: "Outro mês" no Custo de pessoal abre a escolha do mês (começa no mês anterior); mês futuro fica recusado na
 *    tela (aviso e botão desligado, nada vai ao servidor); mês passado fecha com a pergunta de sempre; mês já fechado
 *    avisa e a pergunta diz que a foto anterior é substituída. O botão principal continua fechando o mês atual.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: nav.refresh, replace: vi.fn() }) }));
const avisos = vi.hoisted(() => ({ lista: [] as string[], confirmar: vi.fn(async (_o?: unknown) => true) }));
vi.mock("@/components/ui/avisos", async (orig) => ({
  ...(await orig<typeof import("@/components/ui/avisos")>()),
  toast: (m: string) => { avisos.lista.push(m); },
  confirmar: avisos.confirmar,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let caixa: HTMLDivElement;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
let fechados: string[] = [];

beforeEach(() => {
  chamadas.length = 0; avisos.lista.length = 0; fechados = [];
  avisos.confirmar.mockClear(); avisos.confirmar.mockImplementation(async () => true);
  nav.refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo: init.body ? JSON.parse(String(init.body)) : null });
    const corpo = metodo === "GET" ? { atual: "2026-12", fechados } : { ok: true, colaboradores: 3, comDados: 3, total: 9000 };
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

async function montar(el: unknown) {
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(el as any); });
  await act(async () => {});
}
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const clicar = async (el: Element | null) => { await act(async () => { (el as HTMLElement).click(); }); await act(async () => {}); };
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const escolher = async (el: Element | null, v: string) => {
  await act(async () => {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v);
    el!.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
};

describe("D6: abas do Fluxo de caixa", () => {
  it("Previsto e Realizado são links com o mês escolhido; a aberta fica marcada", async () => {
    const { AbasLink } = await import("@/components/ui/tabs");
    const { ABAS_FLUXO, hrefFluxoCaixa } = await import("@/lib/financeiro/fluxo-caixa");
    await montar(createElement(AbasLink, { rotulo: "Fluxo de caixa", active: "realizado", tabs: ABAS_FLUXO.map((a) => ({ id: a.id, label: a.label, href: hrefFluxoCaixa(a.id, 11, 2026) })) }));
    const previsto = $("[data-aba='previsto']")!, realizado = $("[data-aba='realizado']")!;
    expect([txt(previsto), txt(realizado)]).toEqual(["Previsto", "Realizado"]);
    expect(previsto.tagName).toBe("A");
    expect(previsto.getAttribute("href")).toBe("/financeiro/fluxo-caixa?mes=11&ano=2026");
    expect(realizado.getAttribute("href")).toBe("/financeiro/fluxo-caixa?aba=realizado&mes=11&ano=2026");
    expect(realizado.getAttribute("aria-current")).toBe("page");
    expect(previsto.getAttribute("aria-current")).toBeNull();
    // a mesma aparência das abas da casa
    expect(realizado.className).toContain("border-acento");
    expect(previsto.className).toContain("border-transparent");
  });
});

describe("D13: fechar outro mês", () => {
  async function abrir() {
    const { FecharMes } = await import("@/components/folha/fechar-mes");
    await montar(createElement(FecharMes, { competencia: "2026-12", rotulo: "dezembro de 2026", jaFechado: false }));
    // FIN-103: "Fechar outro mês" mora no menu ⋮ do fechamento (ao lado do botão parecia trocar o mês da tela)
    expect($('[data-acao="fechar-outro-mes"]')).toBeNull();
    await clicar($("[data-menu-fechamento]"));
    await clicar($('[data-item="fechar-outro-mes"]'));
    expect($("[data-modal-outro-mes]")).toBeTruthy();
  }

  it("FIN-104: sem nenhum colaborador com dados, o botão e o item do menu ficam desligados com o motivo", async () => {
    const { FecharMes, MOTIVO_SEM_DADOS } = await import("@/components/folha/fechar-mes");
    await montar(createElement(FecharMes, { competencia: "2026-12", rotulo: "dezembro de 2026", jaFechado: false, semDados: true }));
    expect(($('[data-acao="fechar-mes"]') as HTMLButtonElement).disabled).toBe(true);
    await clicar($("[data-menu-fechamento]"));
    const item = $('[data-item="fechar-outro-mes"]')!;
    expect(item.getAttribute("aria-disabled") === "true" || (item as HTMLButtonElement).disabled).toBe(true);
    await clicar(item);
    expect($("[data-modal-outro-mes]")).toBeNull();
    expect(MOTIVO_SEM_DADOS).toContain("a foto do mês sairia zerada");
    expect(chamadas).toEqual([]);
  });

  it("começa no mês anterior; mês passado fecha com a pergunta de sempre e avisa por toast", async () => {
    await abrir();
    expect(chamadas[0]).toMatchObject({ url: "/api/folha/meses-fechados", metodo: "GET" });
    expect(($("[data-campo-mes]") as HTMLSelectElement).value).toBe("11");
    expect(($("[data-campo-ano]") as HTMLInputElement).value).toBe("2026");
    await escolher($("[data-campo-mes]"), "6");
    await escolher($("[data-campo-ano]"), "2025");
    const botao = $("[data-confirmar-outro-mes]") as HTMLButtonElement;
    expect(botao.disabled).toBe(false);
    expect(txt(botao)).toBe("Fechar mês");
    await clicar(botao);
    expect((avisos.confirmar.mock.calls[0][0] as { mensagem: string }).mensagem).toBe("Fechar junho de 2025? Grava a foto do custo (o histórico não muda) e trava os lançamentos do mês.");
    expect(chamadas.at(-1)).toMatchObject({ url: "/api/folha/fechar-mes", metodo: "POST", corpo: { competencia: "2025-06" } });
    expect(avisos.lista).toEqual(["junho de 2025 fechado: 3 colaboradores na foto do mês."]);
    expect(nav.refresh).toHaveBeenCalled();
    expect($("[data-modal-outro-mes]")).toBeNull();
  });

  it("mês futuro: recusado na tela (aviso, botão desligado, nada vai ao servidor)", async () => {
    await abrir();
    await escolher($("[data-campo-mes]"), "1");
    await escolher($("[data-campo-ano]"), "2027");
    expect(txt($("[data-motivo-outro-mes]"))).toBe("Não dá para fechar um mês futuro.");
    const botao = $("[data-confirmar-outro-mes]") as HTMLButtonElement;
    expect(botao.disabled).toBe(true);
    await clicar(botao);
    expect(avisos.confirmar).not.toHaveBeenCalled();
    expect(chamadas.filter((c) => c.metodo === "POST")).toEqual([]);
  });

  it("o mês atual também vale (o mesmo do botão principal)", async () => {
    await abrir();
    await escolher($("[data-campo-mes]"), "12");
    expect($("[data-motivo-outro-mes]")).toBeNull();
    expect(($("[data-confirmar-outro-mes]") as HTMLButtonElement).disabled).toBe(false);
  });

  it("mês já fechado: avisa e a pergunta diz que a foto anterior é substituída", async () => {
    fechados = ["2026-11", "2026-03"];
    await abrir();
    expect(txt($("[data-ja-fechado]"))).toBe("Este mês já foi fechado. Fechar de novo substitui a foto anterior.");
    expect(txt($("[data-confirmar-outro-mes]"))).toBe("Refazer fechamento");
    await clicar($("[data-confirmar-outro-mes]"));
    expect((avisos.confirmar.mock.calls[0][0] as { mensagem: string }).mensagem).toContain("novembro de 2026 já foi fechado. Refazer a foto com os dados de agora? A anterior é substituída.");
    expect(chamadas.at(-1)).toMatchObject({ metodo: "POST", corpo: { competencia: "2026-11" } });
  });

  it("o botão principal continua fechando o mês atual", async () => {
    const { FecharMes } = await import("@/components/folha/fechar-mes");
    await montar(createElement(FecharMes, { competencia: "2026-12", rotulo: "dezembro de 2026", jaFechado: false }));
    await clicar($('[data-acao="fechar-mes"]'));
    expect(chamadas.at(-1)).toMatchObject({ metodo: "POST", corpo: { competencia: "2026-12" } });
  });
});
