// @vitest-environment happy-dom
/** A janela "Excluir atividade": diz o que a atividade já tem e oferece cancelar; sem registro, exclui. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ExcluirAtividade } from "@/components/os/ficha/excluir-atividade";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let raiz: Root; let caixa: HTMLDivElement;
const chamadas: { url: string; metodo: string; corpo: unknown }[] = [];
const onExcluida = vi.fn(), onCancelada = vi.fn();
afterEach(() => { act(() => raiz.unmount()); caixa.remove(); vi.unstubAllGlobals(); chamadas.length = 0; onExcluida.mockClear(); onCancelada.mockClear(); });
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const clicar = async (el: HTMLElement | null) => { await act(async () => { el!.click(); }); await esperar(); };

async function abrir(impacto: unknown, podeCancelar = true) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    chamadas.push({ url, metodo: init?.method ?? "GET", corpo: init?.body ? JSON.parse(String(init.body)) : null });
    return new Response(JSON.stringify(url.endsWith("/impacto") ? impacto : { id: "a1", status: "CANCELADA" }), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
  caixa = document.createElement("div"); document.body.appendChild(caixa); raiz = createRoot(caixa);
  await act(async () => { raiz.render(createElement(ExcluirAtividade, { osId: "os1", atividade: { id: "a1", titulo: "Limpeza" }, podeCancelar, onFechar: () => {}, onExcluida, onCancelada })); });
  await esperar();
}

describe("Excluir atividade", () => {
  it("com registro: lista o que tem, sem Excluir, e Cancelar atividade grava a situação", async () => {
    await abrir({ registro: ["2 fotos ou anexos", "1 material usado"], status: "AGENDADA" });
    expect([...document.querySelectorAll("[data-registro-atividade] li")].map((l) => l.textContent)).toEqual(["2 fotos ou anexos", "1 material usado"]);
    expect($("[data-confirmar-excluir-atividade]")).toBeNull();
    await clicar($("[data-cancelar-em-vez]"));
    expect(chamadas.at(-1)).toEqual({ url: "/api/ordens/os1/atividades/a1", metodo: "PUT", corpo: { status: "CANCELADA" } });
    expect(onCancelada).toHaveBeenCalledWith({ id: "a1", status: "CANCELADA" });
  });
  it("concluída, ou sem permissão de mudar a situação: não oferece cancelar", async () => {
    await abrir({ registro: ["Atividade concluída"], status: "CONCLUIDA" });
    expect($("[data-cancelar-em-vez]")).toBeNull();
    expect(document.body.textContent).toContain("Arquivar atividades");
  });
  it("sem registro: confirma e exclui", async () => {
    await abrir({ registro: [], status: "AGENDADA" });
    await clicar($("[data-confirmar-excluir-atividade]"));
    expect(chamadas.at(-1)).toMatchObject({ metodo: "DELETE" });
    expect(onExcluida).toHaveBeenCalled();
  });
});
