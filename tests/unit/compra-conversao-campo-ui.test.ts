// @vitest-environment happy-dom
/** O campo "Conversão de unidade de medida" da linha da compra: a mesma unidade com outro nome não pede nada, mas a conversão do cadastro continua valendo */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ConversaoDoItem } from "@/components/compras/conversao-item";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, caixa: HTMLDivElement, cadastro: { fornecedorId: string | null; unidade: string; fator: number }[];
beforeEach(() => {
  cadastro = []; vi.useFakeTimers();
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => cadastro })));
  caixa = document.body.appendChild(document.createElement("div")); root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); });

function Linha({ unidade, produto, inicial = "" }: { unidade: string; produto: string; inicial?: string }) {
  const [fator, setFator] = useState(inicial);
  return createElement(ConversaoDoItem, { produtoId: "p1", unidade, unidadeProduto: produto, fator, quantidade: 2, onFator: setFator, className: "col-span-12" });
}
const ver = async (unidade: string, produto: string, inicial?: string) => {
  await act(async () => { root.render(createElement(Linha, { key: `${unidade}${produto}${inicial}`, unidade, produto, inicial })); });
  await act(async () => { await vi.advanceTimersByTimeAsync(500); });
  return caixa.querySelector<HTMLInputElement>('[data-campo="fatorConversao"]');
};

describe("campo de conversão da compra", () => {
  it.each([["pç", "un"], ["peça", "un"], ["un", "pc"], ["metro", "m"], ["metros", "m"], [" UN ", "un"]])("%s num produto em %s: nada aparece nem ocupa a linha", async (u, p) => {
    expect(await ver(u, p)).toBeNull();
    expect(caixa.innerHTML).toBe("");
  });
  it.each([["rolo", "m"], ["caixa", "un"], ["lt", "l"]])("%s num produto em %s: pede a conversão", async (u, p) => {
    expect(await ver(u, p)).not.toBeNull();
    expect(caixa.textContent).toContain("Informe a conversão. Sem ela, só a NF dá entrada no estoque.");
  });
  it("a conversão do cadastro (1 pç = 10 un) aparece preenchida, e apagar para digitar outra não some com o campo", async () => {
    cadastro = [{ fornecedorId: null, unidade: "pç", fator: 10 }];
    const campo = (await ver("pç", "un"))!;
    expect([campo.value, caixa.textContent!.includes("Entra no estoque: 20 un")]).toEqual(["10", true]);
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(campo, ""); campo.dispatchEvent(new Event("input", { bubbles: true })); });
    expect(caixa.textContent).toContain("Sem a conversão, entram 2 un no estoque.");
  });
  it("a linha gravada com conversão abre com ela; 1 para 1 no cadastro não mostra nada", async () => {
    expect((await ver("pç", "un", "12"))!.value).toBe("12");
    cadastro = [{ fornecedorId: null, unidade: "pç", fator: 1 }];
    expect(await ver("pç", "un")).toBeNull();
  });
});
