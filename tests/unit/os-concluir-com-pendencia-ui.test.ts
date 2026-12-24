// @vitest-environment happy-dom
/** Concluir a atividade com resposta faltando: o aviso diz o que falta e leva à tela em que se responde. */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: () => {}, back: vi.fn() }),
  usePathname: () => "/ordens/os1", useSearchParams: () => new URLSearchParams(),
}));
let raiz: Root; let caixa: HTMLDivElement;
beforeAll(async () => { await import("@/components/os/ficha/editar-atividade"); }, 120_000);
afterEach(() => { act(() => raiz.unmount()); caixa.remove(); vi.unstubAllGlobals(); });
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const ATIVIDADE = {
  id: "at1", status: "EM_ANDAMENTO", titulo: "Visita", tipoOs: null, duracaoMin: 60, dataAgendada: "2026-12-11T12:00:00Z", iniciadaEm: "2026-12-11T12:00:00Z", observacao: "",
  tecnico: { id: "t1", nome: "Rui" }, tecnicoId: "t1", tecnicosEquipe: [], equipes: [], classificacao: null,
};

async function concluir(recusa: { status: number; corpo: unknown }) {
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit = {}) => {
    const r = init.method === "PUT" ? recusa : { status: 200, corpo: [] };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
  const { EditarAtividadePagina } = await import("@/components/os/ficha/editar-atividade");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); raiz = createRoot(caixa);
  await act(async () => { raiz.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(EditarAtividadePagina, { osId: "os1", atividade: ATIVIDADE, onSalvo: () => {} }) })); });
  await esperar();
  const sel = $("[data-situacao-atividade]") as HTMLSelectElement;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(sel, "CONCLUIDA"); sel.dispatchEvent(new Event("change", { bubbles: true })); });
  await act(async () => { $("[data-salvar-atividade]")!.click(); });
  await esperar();
}

describe("Editar atividade: concluir com pendência", () => {
  it("falta resposta: mostra o que falta e o caminho, em outra aba para não perder o que foi alterado", async () => {
    await concluir({ status: 422, corpo: { erro: "Para concluir, falta: Split da recepção: 3 itens.", pendencias: [{ equipamentoId: "e1" }] } });
    expect($("[data-erro-editar-atividade]")!.textContent).toContain("Split da recepção: 3 itens");
    const link = $("[data-responder-o-que-falta]")!;
    expect(link.getAttribute("href")).toBe("/ordens/os1/atividades/at1/executar");
    expect(link.getAttribute("target")).toBe("_blank");
  });
  it("outro erro não oferece o caminho", async () => {
    await concluir({ status: 409, corpo: { erro: "Pedido do cliente não informado." } });
    expect($("[data-erro-editar-atividade]")).toBeTruthy();
    expect($("[data-responder-o-que-falta]")).toBeNull();
  });
});
