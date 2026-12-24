// @vitest-environment happy-dom
/** Trocar por outro: a prévia aparece antes, o que falta fica no campo, e o fim abre a ficha do novo carregada de novo */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const abriu = vi.hoisted(() => [] as string[]);
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/equipamentos/a", useSearchParams: () => new URLSearchParams("") }));
vi.mock("@/components/listagem/painel-sobre-lista", () => ({ abrirFichaCriada: (d: string) => abriu.push(d) }));

let root: Root | null = null;
let corpos: any[] = [];
let resposta: { status: number; corpo: unknown };
beforeEach(() => {
  abriu.length = 0; corpos = []; resposta = { status: 201, corpo: { id: "novo1", aviso: null } };
  vi.stubGlobal("fetch", vi.fn(async (_: string, init?: RequestInit) => {
    if (init?.method !== "POST") return new Response(JSON.stringify({ local: "Sul · Recepção", avisos: ["O novo assume 3 OS futuras do Plano."] }), { status: 200 });
    corpos.push(JSON.parse(String(init.body)));
    return new Response(JSON.stringify(resposta.corpo), { status: resposta.status });
  }));
});
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });
const esperar = () => act(async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 20)); });
const tela = () => (document.body.textContent ?? "").replace(/\s+/g, " ");
const escrever = (n: string, v: string) => act(async () => {
  const i = document.querySelector<HTMLInputElement>(`[data-janela-troca] input[name=${n}]`)!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(i, v); i.dispatchEvent(new Event("input", { bubbles: true }));
});
const clicar = async (s: string) => { await act(async () => { document.querySelector<HTMLElement>(s)!.click(); }); await esperar(); };
async function montar(acoes: ("visualizar" | "criar" | "excluir")[] = ["visualizar", "criar", "excluir"], dele: object = {}) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { TrocarEquipamento } = await import("@/components/equipamentos/trocar-equipamento");
  const caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: montarPermissoes({ equipamentos: acoes }), children: createElement(TrocarEquipamento, { equipamento: { id: "a", marca: "LG", modelo: "S4", patrimonio: "T-1", capacidade: "12.000 BTU/h", ...dele } }) })); });
}

describe("trocar por outro (tela)", () => {
  it("prévia, campos que faltam, gravação e a ficha do novo", async () => {
    await montar();
    await clicar("[data-trocar-equipamento]");
    expect(tela()).toContain("O novo assume 3 OS futuras do Plano.");
    await clicar("[data-confirmar-troca]");
    expect(tela()).toContain("Informe a marca."); expect(tela()).toContain("Informe o modelo.");
    expect(corpos).toEqual([]);
    await escrever("marca", "Daikin"); await escrever("modelo", "FTX");
    await clicar("[data-confirmar-troca]");
    expect(corpos[0]).toMatchObject({ marca: "Daikin", modelo: "FTX", patrimonio: "T-1", capacidade: "12.000 BTU/h" });
    expect(abriu).toEqual(["/equipamentos/novo1"]);
  });
  it("quem sai sem marca nem modelo (esperam a visita) aparece pelo nome ou pelo tipo", async () => {
    await montar(undefined, { marca: "", modelo: "", nome: "Split da recepção" });
    await clicar("[data-trocar-equipamento]");
    expect(tela()).toContain("Sai: Split da recepção · Sul");
    act(() => root?.unmount()); document.body.innerHTML = "";
    await montar(undefined, { marca: "", modelo: "", tipo: "AR_CONDICIONADO_SPLIT", tipoEquipamento: { nome: "Split Hi-Wall" } });
    await clicar("[data-trocar-equipamento]");
    expect(tela()).toContain("Sai: Split Hi-Wall — 12.000 BTU/h · Sul");
  });
  it("recusa do servidor fica na janela, com o que foi digitado", async () => {
    resposta = { status: 409, corpo: { erro: "Equipamento inativo. Reative para trocar." } };
    await montar();
    await clicar("[data-trocar-equipamento]");
    await escrever("marca", "Daikin"); await escrever("modelo", "FTX");
    await clicar("[data-confirmar-troca]");
    expect(tela()).toContain("Equipamento inativo. Reative para trocar.");
    expect(document.querySelector<HTMLInputElement>("[data-janela-troca] input[name=marca]")!.value).toBe("Daikin");
    expect(abriu).toEqual([]);
  });
  it("sem permissão de excluir, o botão não aparece", async () => {
    await montar(["visualizar", "criar"]);
    expect(document.querySelector("[data-trocar-equipamento]")).toBeNull();
  });
});
