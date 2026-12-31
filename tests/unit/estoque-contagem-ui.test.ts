// @vitest-environment happy-dom
/**
 * ESTOQUE-CONTAGEM (parte 1) — a tela de CONTAR num DOM de verdade: abre a lista (sem saldo), digita e vai para o
 * próximo, a fila do aparelho guarda sem sinal e sobe quando o sinal volta, busca e inclui produto fora da lista, e
 * concluir avisa os não contados. Dados fictícios.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const navegacao = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: navegacao.refresh, push: navegacao.push, replace: vi.fn() }), usePathname: () => "/estoque/contagens/c1/contar", useSearchParams: () => new URLSearchParams() }));
const avisos = vi.hoisted(() => ({ toasts: [] as string[], confirmar: vi.fn(async () => true) }));
vi.mock("@/components/ui/avisos", () => ({ toast: (m: string) => avisos.toasts.push(m), confirmar: avisos.confirmar }));

const DADOS = {
  id: "c1", numero: "CNT-1", local: "Almoxarifado", categoria: null, situacao: "ABERTA", recontagem: false,
  itens: [
    { id: "i1", produtoId: "p1", nome: "Capacitor 35uF", codigo: 12, gtin: null, unidade: "un", quantidade: null, recontar: false, incluido: false },
    { id: "i2", produtoId: "p2", nome: "Gás R-410A", codigo: 3, gtin: null, unidade: "kg", quantidade: null, recontar: false, incluido: false },
    { id: "i3", produtoId: "p3", nome: "Tubo de cobre 1/4", codigo: 1, gtin: "7891234567895", unidade: "kg", quantidade: null, recontar: false, incluido: false },
  ],
};

let root: Root; let caixa: HTMLDivElement;
let pedidos: { url: string; metodo: string; corpo: any }[];
let semSinal = false;
let largo = false;

beforeEach(() => {
  localStorage.clear();
  // Celular: um produto por vez (a tabela é do computador)
  largo = false;
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: largo, media: q, addEventListener() {}, removeEventListener() {} }));
  avisos.toasts = []; avisos.confirmar.mockClear(); navegacao.push.mockClear();
  pedidos = []; semSinal = false;
  Object.defineProperty(navigator, "onLine", { configurable: true, get: () => !semSinal });
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entrada); const metodo = init?.method ?? "GET";
    if (semSinal) throw new TypeError("Failed to fetch");
    const corpo = init?.body ? JSON.parse(String(init.body)) : undefined;
    pedidos.push({ url, metodo, corpo });
    let r: unknown = {};
    if (url.startsWith("/api/estoque/contagens/c1?para=contar")) r = DADOS;
    else if (metodo === "POST" && url.endsWith("/itens")) r = { gravados: corpo.itens.map((i: any) => ({ produtoId: i.produtoId, quantidade: i.quantidade })) };
    else if (url.includes("/itens?q=")) r = { produtos: [{ id: "p9", nome: "Fita aluminizada", codigo: 9, gtin: null, unidade: "un" }] };
    else if (url.endsWith("/concluir")) r = { ok: true, situacao: "APROVADA" };
    return new Response(JSON.stringify(r), { status: 200, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => { if (root) act(() => root.unmount()); caixa?.remove(); document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const $ = <T extends Element = HTMLElement>(s: string) => (document.body.querySelector(s) as T | null);
const $$ = (s: string) => [...document.body.querySelectorAll(s)] as HTMLElement[];
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const esperar = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); }); };
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const digitar = async (el: Element | null, valor: string) => {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
};
const enviar = async (form: Element | null) => { await act(async () => { (form as HTMLFormElement).requestSubmit(); }); await esperar(); };

async function montar() {
  const { Contar } = await import("@/components/estoque/contagem/contar");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(Contar, { contagemId: "c1", voltar: "/estoque/contagens" })); });
  await esperar();
}

describe("Contar (celular)", () => {
  it("abre a lista às cegas; digita, Próximo leva ao próximo não contado e grava no servidor", async () => {
    await montar();
    expect(texto($("[data-progresso]"))).toBe("0/3 contados");
    expect(document.body.textContent).not.toMatch(/saldo|sistema/i);
    await clicar($('[data-item="p1"]'));
    expect($("[data-item-atual]")?.getAttribute("data-item-atual")).toBe("p1");
    await digitar($("[data-quantidade]"), "4");
    await enviar($("[data-item-atual]"));
    expect($("[data-item-atual]")?.getAttribute("data-item-atual")).toBe("p2");
    const post = pedidos.find((p) => p.metodo === "POST" && p.url.endsWith("/itens"));
    expect(post?.corpo.itens).toEqual([{ produtoId: "p1", quantidade: 4, contadoEm: expect.any(String) }]);
    expect(texto($("[data-progresso]"))).toBe("1/3 contados");
    expect(localStorage.getItem("frivo:contagem:c1:fila")).toBe("{}");
  });

  it("Pular leva ao próximo sem contar este; com quantidade escrita, só Próximo", async () => {
    await montar();
    await clicar($('[data-item="p1"]'));
    await clicar($("[data-pular]"));
    expect($("[data-item-atual]")?.getAttribute("data-item-atual")).toBe("p2");
    expect(texto($("[data-progresso]"))).toBe("0/3 contados");
    expect(pedidos.some((p) => p.metodo === "POST")).toBe(false);
    await digitar($("[data-quantidade]"), "1");
    expect($("[data-pular]")).toBeNull();
  });

  it("sem sinal: fica na fila do aparelho (e sobrevive a reabrir); com sinal, sobe sozinho", async () => {
    await montar();
    semSinal = true;
    await clicar($('[data-item="p3"]'));
    await digitar($("[data-quantidade]"), "2,5");
    await enviar($("[data-item-atual]"));
    expect(texto($("[data-fila]"))).toMatch(/1 a enviar/);
    expect(JSON.parse(localStorage.getItem("frivo:contagem:c1:fila")!).p3).toMatchObject({ quantidade: 2.5 });
    // Reabre sem sinal: a cópia e a fila do aparelho valem
    act(() => root.unmount()); caixa.remove();
    await montar();
    expect(texto($('[data-item="p3"] [data-contado]'))).toBe("");
    await clicar($('[role="tab"][aria-selected="false"]')); // "Todos"
    expect(texto($('[data-item="p3"] [data-contado]'))).toBe("2,5 kg (a enviar)");
    semSinal = false;
    await act(async () => { window.dispatchEvent(new Event("online")); });
    await esperar();
    expect(pedidos.filter((p) => p.metodo === "POST").map((p) => p.corpo.itens[0])).toEqual([expect.objectContaining({ produtoId: "p3", quantidade: 2.5 })]);
    expect($("[data-fila]")).toBeNull();
  });

  it("busca fora da lista e inclui; concluir avisa os não contados e volta para a lista", async () => {
    await montar();
    await digitar($("[data-busca]"), "fita");
    await enviar($("[data-busca]")!.closest("form"));
    await clicar($('[data-incluir-produto="p9"]'));
    await digitar($("[data-quantidade]"), "6");
    await enviar($("[data-item-atual]"));
    expect(pedidos.find((p) => p.metodo === "POST")?.corpo.itens[0]).toMatchObject({ produtoId: "p9", quantidade: 6 });
    await clicar($("[data-concluir]"));
    expect(avisos.confirmar).toHaveBeenCalledWith(expect.objectContaining({ mensagem: "3 produtos não contados ficam fora do ajuste. Concluir e ajustar o saldo?" }));
    expect(pedidos.some((p) => p.url.endsWith("/concluir"))).toBe(true);
    expect(navegacao.push).toHaveBeenCalledWith("/estoque/contagens");
  });

  it("o código de barras digitado (ou lido) abre o produto", async () => {
    await montar();
    await digitar($("[data-busca]"), "7891234567895");
    await enviar($("[data-busca]")!.closest("form"));
    expect($("[data-item-atual]")?.getAttribute("data-item-atual")).toBe("p3");
    expect($$("[data-item]").length).toBe(3);
  });
});

describe("conferência do almoxarifado com o estoque do veículo ligado", () => {
  const base = {
    id: "c1", numero: "CNT-7", local: "Almoxarifado", categoria: null, responsavelId: "u1", responsavel: "Ana", situacao: "CONFERENCIA", observacao: null, criadoEm: "2026-12-22T12:00:00Z",
    concluidaEm: null, aprovadaEm: null, canceladaEm: null, cancelamentoMotivo: null, abertaPor: null, aprovadaPor: null, canceladaPor: null, 
    resumo: { contados: 1, naoContados: 0, iguais: 0, sobras: 0, faltas: 1, semCusto: 0, valorSobra: 0, valorFalta: -18.75, valorLiquido: -18.75 },
  };
  const linha = { id: "i1", nome: "Gás R-410A", codigo: 3, unidade: "kg", quantidade: 70, saldoSistema: 71.5, diferenca: -1.5, valor: -18.75, situacao: "PENDENTE", incluido: false, recontagens: 0, aprovadoEm: null, aprovadoPor: null };
  const abrir = async (dados: object) => {
    const { Conferencia } = await import("@/components/estoque/contagem/conferencia");
    caixa = document.createElement("div"); document.body.append(caixa); root = createRoot(caixa);
    await act(async () => root.render(createElement(Conferencia, { dados: { ...base, ...dados } as any, souQuemConta: false })));
  };

  it("mostra a conta empresa − veículos = almoxarifado, a placa de cada um e o aviso do veículo sem contagem", async () => {
    await abrir({
      descontaVeiculos: true, veiculosSemContagem: ["VAN2A11"],
      linhas: [{ ...linha, conta: { empresa: 81.75, veiculos: 10.25, porVeiculo: [{ placa: "VAN1A11", quantidade: 8.25 }, { placa: "VAN2A11", quantidade: 2 }] } }],
    });
    expect(texto($("[data-conta]"))).toBe("Empresa 81,75 − veículos 10,25 = almoxarifado 71,5");
    expect(texto($("[data-por-veiculo]"))).toBe("Nos veículos: VAN1A11 8,25 · VAN2A11 2");
    expect($("[data-desconta-veiculos]")).toBeTruthy();
    expect(texto($("[data-veiculos-sem-contagem]"))).toContain("VAN2A11");
  });

  it("sem a conta (desligado ou contagem de veículo): a linha de sempre", async () => {
    await abrir({ linhas: [linha] });
    expect($("[data-conta]") ?? $("[data-desconta-veiculos]") ?? $("[data-veiculos-sem-contagem]")).toBeNull();
    expect([$("[data-celula=inicial]"), $("[data-celula=inventariada]"), $("[data-celula=ajuste]")].map(texto)).toEqual(["Inicial 71,5 kg", "Inventariada 70 kg", "Ajuste −1,5"]);
  });
});
