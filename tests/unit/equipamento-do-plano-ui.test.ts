// @vitest-environment happy-dom
/**
 * "Cadastrar equipamento" dentro do plano (PMOC): o equipamento criado já entra no plano, pela rota dele. Recusado, o
 * cadastro fica e a tela diz por quê. Fora do plano, nada muda.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }), usePathname: () => "/equipamentos/novo", useSearchParams: () => new URLSearchParams("") }));
const abriu = vi.hoisted(() => vi.fn());
vi.mock("@/components/listagem/painel-sobre-lista", async (orig) => ({ ...(await orig<object>()), abrirFichaCriada: abriu }));

let root: Root | null = null; let gravou: string[] = []; let doPlano = { status: 200, corpo: {} as unknown };
const LOCAL = { id: "u1", nome: "Matriz", clienteId: "c1", cliente: { id: "c1", nome: "Cliente Exemplo" } };
beforeEach(() => {
  gravou = []; doPlano = { status: 200, corpo: {} }; abriu.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const m = init?.method ?? "GET";
    const r = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
    if (m === "GET") return r(url.startsWith("/api/unidades/u1") ? LOCAL : url.startsWith("/api/unidades") ? [LOCAL] : url.startsWith("/api/clientes") ? [LOCAL.cliente] : []);
    gravou.push(`${m} ${url}`);
    return url.startsWith("/api/pmocs") ? r(doPlano.corpo, doPlano.status) : r({ id: "novo1" }, 201);
  }));
});
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });
const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 40)); });
const texto = (e: Element | null) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();

async function cadastrar(props: object) {
  const [{ PermissoesProvider }, { EquipamentoForm }, { Avisos }] = await Promise.all([import("@/components/providers/permissoes-provider"), import("@/components/forms/equipamento-form"), import("@/components/ui/avisos")]);
  const caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: montarPermissoes({ equipamentos: ["visualizar", "criar", "editar"] }), children: createElement("div", null, createElement(EquipamentoForm as any, { unidadeIdFixo: "u1", ...props }), createElement(Avisos)) } as any)); });
  await esperar();
  await act(async () => { document.querySelector<HTMLElement>('[data-campo-nome="tipo"] [role="combobox"]')!.click(); });
  await act(async () => { document.querySelector<HTMLElement>('[role="option"]')!.click(); });
  await act(async () => { [...document.querySelectorAll("button")].filter((b) => texto(b) === "Cadastrar equipamento").at(-1)!.click(); });
  await esperar();
}

describe("equipamento cadastrado de dentro do plano", () => {
  it("entra no plano e volta para a aba Equipamentos", async () => {
    await cadastrar({ pmocId: "p1", voltar: "/pmoc/p1?aba=equipamentos" });
    expect(gravou).toEqual(["POST /api/equipamentos", "POST /api/pmocs/p1/equipamentos"]);
    expect(abriu).toHaveBeenCalledWith("/pmoc/p1?aba=equipamentos");
  });

  it("o plano recusou: diz o motivo antes de sair", async () => {
    doPlano = { status: 409, corpo: { erro: "PMOC inativo: reative antes de editar." } };
    await cadastrar({ pmocId: "p1", voltar: "/pmoc/p1?aba=equipamentos" });
    expect(texto(document.querySelector("[data-confirmacao]"))).toContain("PMOC inativo: reative antes de editar.");
    expect(abriu).not.toHaveBeenCalled();
    await act(async () => { document.querySelector<HTMLElement>("[data-confirmar-sim]")!.click(); }); await esperar();
    expect(abriu).toHaveBeenCalledTimes(1);
  });

  it("fora do plano: só cadastra", async () => {
    await cadastrar({});
    expect(gravou).toEqual(["POST /api/equipamentos"]);
    expect(abriu).toHaveBeenCalledWith("/equipamentos/novo1");
  });
});
