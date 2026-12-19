// @vitest-environment happy-dom
/**
 * VO-28 (cobertura-operacional.md): o Orçamento › Editar abria rolado até o fim do formulário quando a forma de
 * pagamento era um texto livre ("Outro"): o campo do texto tinha autoFocus e roubava o foco ao montar. Agora o
 * foco vai ao campo só quando a pessoa escolhe "Outro" na lista.
 */
import { afterEach, describe, expect, it } from "vitest";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { FormaPagamentoCampo } from "@/components/orcamento/campos-corporativos";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ""; });

async function montar(inicial: string) {
  const caixa = document.createElement("div");
  document.body.appendChild(caixa);
  function Teste() {
    const [v, setV] = useState(inicial);
    return createElement(FormaPagamentoCampo, { valor: v, onChange: setV, id: "fp" });
  }
  await act(async () => { root = createRoot(caixa); root.render(createElement(Teste)); });
}
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
async function escolher(v: string) {
  const sel = $("[data-forma-pagamento-opcao]") as HTMLSelectElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(sel, v);
    sel.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

describe("VO-28: forma de pagamento sem roubar o foco ao abrir", () => {
  it("orçamento que já tem texto livre: o campo aparece com o texto, mas o foco não vai para ele", async () => {
    await montar("40% na aprovação e 60% em 30 dias");
    const campo = $("[data-forma-pagamento-outro]") as HTMLInputElement;
    expect(campo.value).toBe("40% na aprovação e 60% em 30 dias");
    expect(document.activeElement).not.toBe(campo);
  });

  it("escolher 'Outro' na lista leva o foco ao campo do texto", async () => {
    await montar("PIX");
    expect($("[data-forma-pagamento-outro]")).toBeNull();
    await escolher("OUTRO");
    expect(document.activeElement).toBe($("[data-forma-pagamento-outro]"));
  });
});
