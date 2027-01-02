// @vitest-environment happy-dom
/**
 * Equipamento, novo e edição: o que falta aparece de uma vez, no campo, com foco no primeiro (o padrão de
 * components/ui/formulario-erros). Antes, uma faixa geral dizia um grupo por vez, sem marcar campo nenhum.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/equipamentos/novo", useSearchParams: () => new URLSearchParams(""),
}));

let root: Root | null = null;
let gravou: string[] = []; let corpo: any = null;
let resposta: { status: number; corpo: unknown } = { status: 200, corpo: { id: "e1" } };
beforeEach(() => {
  gravou = []; resposta = { status: 200, corpo: { id: "e1" } };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const grava = (init?.method ?? "GET") !== "GET";
    if (grava) { gravou.push(`${init!.method} ${url}`); corpo = JSON.parse(String(init!.body)); }
    return new Response(JSON.stringify(grava ? resposta.corpo : []), { status: grava ? resposta.status : 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 40)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const campo = (n: string) => document.querySelector<HTMLElement>(`[data-campo-nome="${n}"]`);
const comErro = () => [...document.querySelectorAll("[data-campo-com-erro]")].map((e) => e.getAttribute("data-campo-nome"));
const salvar = async (t: string) => { await act(async () => { [...document.querySelectorAll("button")].filter((b) => txt(b) === t).at(-1)!.click(); }); await esperar(); };

async function montar(props: Record<string, unknown> = {}) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { EquipamentoForm } = await import("@/components/forms/equipamento-form");
  const caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: montarPermissoes({ equipamentos: ["visualizar", "criar", "editar"] }), children: createElement(EquipamentoForm as any, props) }));
  });
  await esperar();
}
const GRAVADO = {
  id: "e1", tipo: "SPLIT", marca: "LG", modelo: "Dual", unidadeId: "u1", ativo: true, fotos: [], atualizadoEm: "2026-12-24T10:00:00.000Z",
  unidade: { id: "u1", nome: "Matriz", clienteId: "c1", cliente: { id: "c1", nome: "Cliente Exemplo" } },
};

describe("equipamento: erro no campo", () => {
  it("novo e vazio: marca os dois que faltam, foca o primeiro e não grava", async () => {
    await montar();
    await salvar("Cadastrar equipamento");
    expect(comErro()).toEqual(["tipo", "clienteId"]); // marca e modelo podem esperar a visita (#1860)
    expect(txt(campo("tipo"))).toContain("Escolha o tipo de equipamento.");
    expect(campo("tipo")!.contains(document.activeElement)).toBe(true);
    expect(gravou).toEqual([]);
  });

  it("o erro some ao corrigir o campo, e só o dele", async () => {
    await montar();
    await salvar("Cadastrar equipamento");
    await act(async () => { campo("tipo")!.querySelector<HTMLElement>('[role="combobox"]')!.click(); });
    await act(async () => { document.querySelector<HTMLElement>('[role="option"]')!.click(); });
    await esperar();
    expect(comErro()).toEqual(["clienteId"]);
  });

  it("na edição, o erro de outra aba abre a aba dele", async () => {
    await montar({ initialData: { ...GRAVADO, tipo: "" }, abaInicial: "tecnicos" });
    await salvar("Salvar");
    expect(txt(document.querySelector('[role="tab"][aria-selected="true"]'))).toBe("Identificação");
    expect(comErro()).toEqual(["tipo"]);
    expect(gravou).toEqual([]);
  });

  it("garantia que termina antes de começar: no Fim da garantia", async () => {
    await montar({ initialData: { ...GRAVADO, garantiaInicio: "2026-12-10", garantiaAte: "2026-12-01" } });
    await salvar("Salvar");
    expect(comErro()).toEqual(["garantiaAte"]);
    expect(gravou).toEqual([]);
  });

  it.each(["10 HP", "28 kW", "7.000 kcal/h", "12000 btu"])("capacidade gravada %s: salvar sem mexer nela não a muda", async (capacidade) => {
    await montar({ initialData: { ...GRAVADO, capacidade } });
    await salvar("Salvar");
    expect(corpo.capacidade).toBe(capacidade);
  });

  it("recusa do servidor continua na faixa do topo", async () => {
    resposta = { status: 400, corpo: { erro: "Unidade não encontrada. Atualize a página." } };
    await montar({ initialData: GRAVADO });
    await salvar("Salvar");
    expect(gravou).toEqual(["PUT /api/equipamentos/e1"]);
    expect(txt(document.querySelector("[data-resumo-erros]"))).toContain("Unidade não encontrada. Atualize a página.");
  });
});
