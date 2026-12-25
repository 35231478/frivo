// @vitest-environment happy-dom
/**
 * O cadastro aberto por cima da lista de Clientes: o X e o Esc voltam para a lista com a aba, o quadro e a pesquisa de
 * antes, e ela continua à vista por baixo. O painel da lista (PainelDaLista) e o do cadastro usavam o mesmo atributo: a
 * lista se tomava pelo cadastro aberto, não guardava o endereço e sumia (regressão de 24/12).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
import { MemoriaDaLista, PainelSobreLista, SobreLista, usePainelSobreLista } from "@/components/listagem/painel-sobre-lista";
import { PainelDaLista } from "@/components/listagem/painel-lista";

let root: Root | undefined;
afterEach(() => { act(() => root?.unmount()); document.body.innerHTML = ""; push.mockClear(); });
const X = () => h("button", { id: "x", onClick: usePainelSobreLista()?.fechar }, "Fechar");

describe("voltar do cadastro para a lista", () => {
  it.each(["x", "esc"])("pelo %s, a lista volta com os filtros e fica à vista por baixo", async (jeito) => {
    window.history.replaceState(null, "", "/clientes?perfil=clientes&inativos=todos");
    const caixa = document.body.appendChild(document.createElement("div"));
    root = createRoot(caixa);
    const tela = (aberto: boolean) => act(async () => root!.render(h("div", null, h(MemoriaDaLista),
      h("div", { "data-lista-sob-painel": "" }, h(PainelDaLista, null, h("button", { id: "linha" }, "Rota Livre"))),
      aberto && h(SobreLista, null, h(PainelSobreLista, { titulo: "Rota Livre", rotaLista: "/clientes" } as any, h(X))))));
    await tela(false);
    document.getElementById("linha")!.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    window.history.replaceState(null, "", "/clientes/c1");
    await tela(true);
    expect(document.querySelector<HTMLElement>("[data-painel-lista]")!.style.display).toBe("");
    await act(async () => { if (jeito === "x") document.getElementById("x")!.click(); else window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true })); });
    expect(push).toHaveBeenCalledWith("/clientes?perfil=clientes&inativos=todos", { scroll: false });
  });
});
