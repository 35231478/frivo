// @vitest-environment happy-dom
/** As sugestões da pesquisa com a lupa de botão: aparecem ao digitar e saem no Enter ou na lupa, sem cobrir a lista. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CampoBusca } from "@/components/listagem/listagem-ui";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root; let caixa: HTMLDivElement;
const pesquisou = vi.fn(), sugerir = vi.fn(async (q: string) => [{ id: q, rotulo: `${q} lavável` }]);
function Lista() {
  const [q, setQ] = useState("");
  return createElement(CampoBusca, { valor: q, onChange: (v: string) => { pesquisou(v); setQ(v); }, placeholder: "Pesquisar", aoConfirmar: true, sugerir });
}
beforeEach(() => { vi.useFakeTimers(); pesquisou.mockClear(); sugerir.mockClear(); caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa); act(() => root.render(createElement(Lista))); });
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.useRealTimers(); });

const campo = () => caixa.querySelector<HTMLInputElement>("[data-busca]")!;
const digitar = (v: string) => act(() => { campo().focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(campo(), v); campo().dispatchEvent(new Event("input", { bubbles: true })); });
const enter = () => act(() => { campo().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
const passar = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const aberta = () => campo().getAttribute("aria-expanded") === "true";

it("sugere enquanto a pessoa digita e fecha no Enter", async () => {
  digitar("filtro"); await passar(400);
  expect(sugerir).toHaveBeenCalledWith("filtro"); expect(aberta()).toBe(true); expect(pesquisou).not.toHaveBeenCalled();
  enter(); await passar(400);
  expect(pesquisou).toHaveBeenCalledWith("filtro"); expect(aberta()).toBe(false);
});

it("o Enter antes da resposta não deixa a sugestão abrir por cima da lista", async () => {
  digitar("filtro"); enter(); await passar(1000);
  expect(pesquisou).toHaveBeenCalledWith("filtro"); expect(aberta()).toBe(false);
});

it("depois de pesquisar, digitar de novo volta a sugerir", async () => {
  digitar("filtro"); enter(); digitar("filtro g"); await passar(400);
  expect(aberta()).toBe(true);
});
