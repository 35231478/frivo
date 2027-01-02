// @vitest-environment happy-dom
/** Retornos na tela: o atalho da lista, o WhatsApp na linha, a janela que já sugere o próximo retorno e o cartão da ficha. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { LinhaNegociacao } from "@/lib/orcamentos/acoes-da-lista";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn(), qs: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: nav.refresh, replace: nav.replace, back: () => {} }),
  usePathname: () => "/orcamentos", useSearchParams: () => new URLSearchParams(nav.qs),
}));
const poder = vi.hoisted(() => ({ editar: true }));
vi.mock("@/components/providers/permissoes-provider", () => ({ usePermissoes: () => ({ pode: (_: string, a: string) => a !== "editar" || poder.editar, role: "OPERADOR" }) }));

const { AcoesDaNegociacao } = await import("@/components/orcamento/linha-da-lista");
const { CartaoRetorno } = await import("@/components/orcamento/retorno-orcamento");
const { AtalhosOrcamentos } = await import("@/components/orcamento/orcamentos-periodo");
const { ListaUrl } = await import("@/components/listagem/lista-url");

let root: Root, caixa: HTMLDivElement;
const aba = { closed: false, location: { href: "" }, close: vi.fn(), opener: null };
const busca = vi.fn(async (_u: string, o?: RequestInit) => new Response(JSON.stringify(o?.method === "POST" ? { whatsappUrl: "https://wa.me/55?text=oi", proximo: "2027-03-15" } : { ok: true }), { status: 200 }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2027-03-10T15:00:00Z"));
  nav.qs = ""; poder.editar = true; aba.location.href = ""; busca.mockClear(); nav.refresh.mockClear(); nav.replace.mockClear();
  vi.stubGlobal("fetch", busca); vi.stubGlobal("open", vi.fn(() => aba));
  caixa = document.body.appendChild(document.createElement("div")); root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ""; vi.useRealTimers(); vi.unstubAllGlobals(); });
const por = async (el: ReactNode) => { await act(async () => root.render(el)); };
const ver = (s: string) => document.querySelector<HTMLElement>(s);
const clicar = async (s: string) => { await act(async () => { ver(s)!.click(); }); await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };

const linha = (x: Partial<LinhaNegociacao> = {}): LinhaNegociacao => ({ id: "o1", codigo: "ORC-9", tokenPublico: "t", status: "ENVIADO", etapa: "ENVIADO", venda: false, proposta: false, desconto: null, retorno: { em: "2027-03-08T00:00:00.000Z", nota: "falar com o síndico" }, ...x });

describe("na lista de retornos", () => {
  it("o botão abre o WhatsApp e, em seguida, a janela com o próximo retorno sugerido; salvar grava e atualiza", async () => {
    await por(createElement(AcoesDaNegociacao, { linha: linha(), retornos: true }));
    await clicar("[data-whatsapp-retorno]");
    expect(busca.mock.calls[0]).toMatchObject(["/api/orcamentos/o1/retorno", { method: "POST" }]);
    expect(aba.location.href).toBe("https://wa.me/55?text=oi");
    expect(ver("[data-depois-do-whatsapp]")).toBeTruthy();
    expect(ver("[data-janela-retorno] textarea")).toHaveProperty("value", "falar com o síndico");
    await clicar("[data-salvar-retorno]");
    expect(JSON.parse(String(busca.mock.calls[1][1]!.body))).toEqual({ retornoEm: "2027-03-15", retornoNota: "falar com o síndico" });
    expect(nav.refresh).toHaveBeenCalled();
    expect(ver("[data-janela-retorno]")).toBeNull();
  });
  it("fora da lista de retornos, sem permissão ou já respondido: sem o botão", async () => {
    await por(createElement(AcoesDaNegociacao, { linha: linha() }));
    expect(ver("[data-whatsapp-retorno]")).toBeNull();
    await por(createElement(AcoesDaNegociacao, { linha: linha({ status: "APROVADO", etapa: "APROVADO", retorno: null }), retornos: true }));
    expect(ver("[data-whatsapp-retorno]")).toBeNull();
    poder.editar = false;
    await por(createElement(AcoesDaNegociacao, { key: "x", linha: linha(), retornos: true }));
    expect(ver("[data-whatsapp-retorno]")).toBeNull();
  });
  it("o atalho conta, liga o filtro em todo o período, e some com zero", async () => {
    const atalho = (retornos: number) => createElement(ListaUrl as any, { chave: "orcamentos", paramBusca: "busca", qAtual: "", rota: "/orcamentos" }, createElement(AtalhosOrcamentos, { retornos }));
    await por(atalho(3));
    const b = [...document.querySelectorAll("button")].find((x) => x.textContent?.includes("Retornos de hoje e atrasados"))!;
    expect(b.textContent).toContain("3");
    await act(async () => b.click());
    expect(String(nav.replace.mock.calls.at(-1)?.[0])).toMatch(/retorno=hoje/);
    expect(String(nav.replace.mock.calls.at(-1)?.[0])).toMatch(/periodo=todos/);
    await por(atalho(0));
    expect(caixa.textContent).not.toContain("Retornos");
  });
});

describe("na ficha", () => {
  const cartao = (em: string | null, podeEditar = true) => createElement(CartaoRetorno, { orcamentoId: "o1", codigo: "ORC-9", podeEditar, retorno: { em, nota: "interno" } });
  it("mostra a data, o atraso e a anotação; sem permissão, só leitura", async () => {
    await por(cartao("2027-03-08T00:00:00.000Z"));
    expect(ver("[data-retorno-em]")!.dataset.retornoEm).toBe("ATRASADO");
    expect(ver("[data-cartao-retorno]")!.textContent).toContain("08/03/2027, atrasado");
    expect(ver("[data-nota-retorno]")!.textContent).toBe("interno");
    await por(cartao("2027-03-08T00:00:00.000Z", false));
    expect(ver("[data-cartao-retorno]")!.querySelectorAll("[data-alterar-retorno], [data-whatsapp-retorno]")).toHaveLength(0);
  });
  it("atrasado, a janela abre em hoje: a data passada não é aceita", async () => {
    await por(cartao("2027-03-08T00:00:00.000Z"));
    await clicar("[data-alterar-retorno]");
    await clicar("[data-salvar-retorno]");
    expect(JSON.parse(String(busca.mock.calls[0][1]!.body)).retornoEm).toBe("2027-03-10");
  });
});
