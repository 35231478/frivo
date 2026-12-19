// @vitest-environment happy-dom
/**
 * ROBO-24, ROBO-25, ROBO-33 e os outros "ao abrir, o foco não entra no diálogo" (docs/varredura/robo/acessibilidade.md):
 * o Modal deixava o foco no botão que o abriu, atrás do fundo escuro. Agora o foco entra no painel; o campo com
 * autoFocus continua com o foco; o Esc fecha e devolve o foco ao botão.
 */
import { afterEach, describe, expect, it } from "vitest";
import { act, createElement, Fragment, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Modal } from "@/components/ui/modal";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ""; });

function Tela({ comCampo }: { comCampo: boolean }) {
  const [aberto, setAberto] = useState(false);
  return createElement("div", null,
    createElement("button", { type: "button", "data-abrir": "", onClick: () => setAberto(true) }, "Nova ART"),
    createElement(Modal, {
      aberto, onFechar: () => setAberto(false), titulo: "Nova ART",
      children: createElement(Fragment, null,
        comCampo ? createElement("input", { "data-campo": "", autoFocus: true }) : createElement("p", null, "Texto"),
        createElement("button", { type: "button" }, "Salvar")),
    }));
}

async function montar(comCampo: boolean) {
  const caixa = document.createElement("div");
  document.body.appendChild(caixa);
  await act(async () => { root = createRoot(caixa); root.render(createElement(Tela, { comCampo })); });
  const botao = document.querySelector<HTMLButtonElement>("[data-abrir]")!;
  botao.focus();
  await act(async () => { botao.click(); });
  return botao;
}

describe("Modal: o foco entra ao abrir", () => {
  it("sem campo com autoFocus: o foco vai para o painel do diálogo, que tem o nome do título", async () => {
    const botao = await montar(false);
    const painel = document.querySelector("[data-painel-modal]")!;
    expect(document.activeElement).toBe(painel);
    expect(document.querySelector("[role=dialog]")!.getAttribute("aria-label")).toBe("Nova ART");
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(document.querySelector("[data-painel-modal]")).toBeNull();
    expect(document.activeElement).toBe(botao);
  });

  it("com campo de autoFocus: o campo continua com o foco, e o Esc devolve o foco ao botão (ROBO-27)", async () => {
    const botao = await montar(true);
    expect(document.activeElement).toBe(document.querySelector("[data-campo]"));
    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(document.querySelector("[data-painel-modal]")).toBeNull();
    expect(document.activeElement).toBe(botao);
  });
});
