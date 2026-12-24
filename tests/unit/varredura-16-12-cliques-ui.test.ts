// @vitest-environment happy-dom
/**
 * Varredura 16/12 — cliques que perdem o que foi digitado ou não respondem, num DOM de verdade (servidor simulado):
 *  - IN-01: o X e o Esc do painel sobre a lista passam pelo "Descartar edições?" quando a edição tem alteração;
 *  - IN-02: com o painel aberto, a lista por baixo não sai na impressão;
 *  - CF-04: Multa e juros do boleto: Salvar travado até a leitura chegar (e se ela falhar); campo vazio é recusado.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: vi.fn(), back: nav.back }),
  usePathname: () => "/clientes/c1/editar", useSearchParams: () => new URLSearchParams(),
}));

let root: Root | null = null;
let caixa: HTMLDivElement | null = null;
let respostas: Record<string, { status: number; corpo: unknown } | "pendente">;
let pedidos: { url: string; metodo: string; corpo: any }[];
beforeEach(() => {
  nav.push.mockClear(); nav.back.mockClear();
  pedidos = []; respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    pedidos.push({ url, metodo, corpo: typeof init.body === "string" ? JSON.parse(init.body) : null });
    const r = respostas[`${metodo} ${url}`] ?? { status: 200, corpo: {} };
    if (r === "pendente") return new Promise<Response>(() => {});
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); root = null; caixa = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el, "elemento a clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const esc = async () => { await act(async () => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); }); await esperar(); };
async function digitar(el: HTMLInputElement | null, v: string) {
  expect(el).toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
    el!.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await esperar();
}
const botaoDaPergunta = (t: string) => [...($("[data-confirmacao]")?.querySelectorAll("button") ?? [])].find((b) => txt(b) === t) ?? null;

async function montar(el: React.ReactElement) {
  const { Avisos } = await import("@/components/ui/avisos");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement("div", null, el, createElement(Avisos)) })); });
  await esperar();
}

/** A edição do cliente no painel sobre a lista: o cabeçalho com o X e um campo dentro do aviso de sair sem salvar */
async function abrirEdicaoNoPainel() {
  const { PainelSobreLista, SobreLista } = await import("@/components/listagem/painel-sobre-lista");
  const { ProtegerSaida } = await import("@/components/ui/proteger-saida");
  const { CabecalhoCliente } = await import("@/components/clientes/cabecalho-cliente");
  const lista = document.createElement("div");
  lista.setAttribute("data-lista-sob-painel", "");
  lista.className = "contents";
  document.body.appendChild(lista);
  const edicao = createElement(ProtegerSaida, { children: [
    createElement(CabecalhoCliente, { key: "cab", titulo: "Clínica Boa Saúde (fictícia)", voltarHref: "/clientes", voltarRotulo: "Voltar", exportar: true }),
    createElement("input", { key: "campo", "data-campo-nome": "" }),
  ] });
  await montar(createElement(SobreLista, { children: createElement(PainelSobreLista, { titulo: "Editar cliente", rotaLista: "/clientes", children: edicao }) }));
  return lista;
}

describe("IN-01: o X e o Esc do painel não perdem o que foi digitado", () => {
  it("sem alteração, o X fecha direto", async () => {
    await abrirEdicaoNoPainel();
    await clicar($("[data-fechar-cliente]"));
    expect($("[data-confirmacao]")).toBeNull();
    expect(nav.push).toHaveBeenCalledWith("/clientes", { scroll: false });
  });

  it("com alteração, o X pergunta; Voltar à edição fica; Descartar edições fecha", async () => {
    await abrirEdicaoNoPainel();
    await digitar($<HTMLInputElement>("[data-campo-nome]"), "Clínica Nova");
    await clicar($("[data-fechar-cliente]"));
    expect(txt($("[data-confirmacao]"))).toContain("Descartar edições?");
    expect(nav.push).not.toHaveBeenCalled();
    await clicar(botaoDaPergunta("Voltar à edição"));
    expect(nav.push).not.toHaveBeenCalled();
    expect($<HTMLInputElement>("[data-campo-nome]")!.value).toBe("Clínica Nova");

    await clicar($("[data-fechar-cliente]"));
    await clicar(botaoDaPergunta("Descartar edições"));
    expect(nav.push).toHaveBeenCalledTimes(1);
    expect(nav.push).toHaveBeenCalledWith("/clientes", { scroll: false });
  });

  it("com alteração, o Esc também pergunta antes de fechar", async () => {
    await abrirEdicaoNoPainel();
    await digitar($<HTMLInputElement>("[data-campo-nome]"), "Clínica Nova");
    await esc();
    expect(txt($("[data-confirmacao]"))).toContain("Descartar edições?");
    expect(nav.push).not.toHaveBeenCalled();
    await clicar(botaoDaPergunta("Descartar edições"));
    expect(nav.push).toHaveBeenCalledWith("/clientes", { scroll: false });
  });
});

describe("IN-02/IN-17: imprimir a ficha não leva a lista de baixo", () => {
  it("com o painel aberto a lista fica print:hidden; ao fechar, volta ao normal; o botão diz Imprimir", async () => {
    const lista = await abrirEdicaoNoPainel();
    expect(lista.classList.contains("print:hidden")).toBe(true);
    expect(txt($("[data-exportar-cliente]"))).toBe("Imprimir");
    act(() => root!.unmount()); root = null;
    expect(lista.classList.contains("print:hidden")).toBe(false);
  });
});

describe("CF-04: Multa e juros (Configurar cobranças: boleto e Pix numa tela só)", () => {
  const URL_B = "/api/configuracoes/cobrancas";
  const salvar = () => $<HTMLButtonElement>("[data-salvar-encargos]")!;
  const LIDO = { BOLETO: { multaPercentual: 2, jurosPercentualMes: 1 }, PIX: { multaPercentual: 2, jurosPercentualMes: 1 } };

  it("antes de a leitura chegar, Salvar fica travado (não grava 0%)", async () => {
    respostas[`GET ${URL_B}`] = "pendente";
    const { CobrancasConfig } = await import("@/components/config/cobrancas-config");
    await montar(createElement(CobrancasConfig));
    expect(salvar().disabled).toBe(true);
    await clicar(salvar());
    expect(pedidos.filter((p) => p.metodo === "PUT")).toEqual([]);
  });

  it("se a leitura falha, avisa e Salvar continua travado", async () => {
    respostas[`GET ${URL_B}`] = { status: 500, corpo: { erro: "falhou" } };
    const { CobrancasConfig } = await import("@/components/config/cobrancas-config");
    await montar(createElement(CobrancasConfig));
    expect(txt($("[data-encargos-falha-leitura]"))).toBe("Não foi possível carregar a multa e os juros. Tentar de novo");
    expect(salvar().disabled).toBe(true);
  });

  it("lido, salva os valores; campo vazio é recusado com a mensagem", async () => {
    respostas[`GET ${URL_B}`] = { status: 200, corpo: LIDO };
    respostas[`PUT ${URL_B}`] = { status: 200, corpo: LIDO };
    const { CobrancasConfig } = await import("@/components/config/cobrancas-config");
    await montar(createElement(CobrancasConfig));
    expect(salvar().disabled).toBe(false);
    expect($<HTMLInputElement>("[data-multa-meio=BOLETO]")!.value).toBe("2");
    await digitar($<HTMLInputElement>("[data-juros-meio=BOLETO]"), "");
    await clicar(salvar());
    expect(txt($("[role=alert]"))).toBe("Preencha a multa e os juros de cada meio. Para não cobrar, use 0.");
    expect(pedidos.filter((p) => p.metodo === "PUT")).toEqual([]);
    await digitar($<HTMLInputElement>("[data-juros-meio=BOLETO]"), "0");
    await clicar(salvar());
    expect(pedidos.filter((p) => p.metodo === "PUT").map((p) => p.corpo)).toEqual([{ ...LIDO, BOLETO: { multaPercentual: 2, jurosPercentualMes: 0 }, antes: LIDO }]);
  });
});
