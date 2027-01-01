// @vitest-environment happy-dom
/**
 * G9 (teste de campo 19/12, OS-4479, iPhone): depois de concluir a atividade, a tela da OS mostrava a lista cortada no
 * meio da tela, o resto em branco e sem os títulos dos blocos. O técnico concluiu com o resumo em edição (teclado
 * aberto): a folha do Concluir saiu da página com o campo ainda focado, e o botão que a abriu (o rodapé da OS) também
 * sumiu na conclusão, então o foco não voltou para lugar nenhum. O Safari do iPhone não avisa quando o campo focado sai
 * da página: o app continuava achando que o teclado estava aberto e a página ficava rolada pelo teclado, com a área do
 * app (fixa, na altura da tela) subida. Prova-se aqui:
 *  - a camada (Modal, TelaInterna) tira o foco do campo ANTES de sair da página, também quando quem a abriu sumiu;
 *  - no app, com o teclado fechado, a página deslocada volta ao alto (só a área do app rola).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement, Fragment, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Modal } from "@/components/ui/modal";
import { paginaDeslocada } from "@/lib/tecnico/area-visivel";
import { useAreaVisivel } from "@/components/tecnico/use-area-visivel";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount()); root = null; document.body.innerHTML = "";
  Object.defineProperty(window, "scrollY", { configurable: true, value: 0 });
  vi.restoreAllMocks();
});

/** A OS em miniatura: o rodapé com "Concluir atividade" abre a folha; concluir tira a folha E o rodapé da tela */
function Os() {
  const [concluida, setConcluida] = useState(false);
  const [aberto, setAberto] = useState(false);
  return createElement("div", null,
    !concluida && createElement("button", { type: "button", "data-rodape-concluir": "", onClick: () => setAberto(true) }, "Concluir atividade"),
    aberto && createElement(Modal, {
      aberto: true, onFechar: () => setAberto(false), titulo: "Concluir atividade", folha: true,
      children: createElement(Fragment, null,
        createElement("textarea", { "data-resumo": "", defaultValue: "Higienização de 18 aparelhos" }),
        createElement("button", { type: "button", "data-confirmar": "", onClick: () => { setAberto(false); setConcluida(true); } }, "Concluir atividade")),
    }));
}

describe("G9: concluir com o resumo em edição não deixa o campo focado sair da página", () => {
  it("a folha do Concluir tira o foco do resumo antes de sair, mesmo com o rodapé (quem a abriu) sumindo junto", async () => {
    const caixa = document.createElement("div");
    document.body.appendChild(caixa);
    await act(async () => { root = createRoot(caixa); root.render(createElement(Os)); });
    await act(async () => { document.querySelector<HTMLButtonElement>("[data-rodape-concluir]")!.click(); });
    const resumo = document.querySelector<HTMLTextAreaElement>("[data-resumo]")!;
    resumo.focus();
    expect(document.activeElement).toBe(resumo);
    // o foco saiu do resumo enquanto ele ainda estava na página (o iPhone fecha o teclado e devolve a tela)
    const saidas: boolean[] = [];
    resumo.addEventListener("blur", () => saidas.push(resumo.isConnected));
    // no iPhone o toque no botão não tira o foco do campo: o clique vai sem mover o foco
    await act(async () => { document.querySelector<HTMLButtonElement>("[data-confirmar]")!.click(); });
    expect(document.querySelector("[data-resumo]")).toBeNull();
    expect(document.querySelector("[data-rodape-concluir]")).toBeNull();
    expect(saidas[0]).toBe(true);
  });

  it("fechar pelo X continua devolvendo o foco a quem abriu", async () => {
    const caixa = document.createElement("div");
    document.body.appendChild(caixa);
    await act(async () => { root = createRoot(caixa); root.render(createElement(Os)); });
    const rodape = document.querySelector<HTMLButtonElement>("[data-rodape-concluir]")!;
    rodape.focus();
    await act(async () => { rodape.click(); });
    document.querySelector<HTMLTextAreaElement>("[data-resumo]")!.focus();
    await act(async () => { document.querySelector<HTMLButtonElement>("[aria-label=Fechar]")!.click(); });
    expect(document.activeElement).toBe(rodape);
  });
});

describe("G9: a página do app não fica deslocada depois do teclado", () => {
  it("regra: página rolada ou área visível descida = deslocada; zoom de pinça não conta", () => {
    expect(paginaDeslocada({ scrollY: 0, visualViewport: { offsetTop: 0, scale: 1 } })).toBe(false);
    expect(paginaDeslocada({ scrollY: 312 })).toBe(true);
    expect(paginaDeslocada({ scrollY: 0, visualViewport: { offsetTop: 280, scale: 1 } })).toBe(true);
    expect(paginaDeslocada({ scrollY: 0, visualViewport: { offsetTop: 280, scale: 2 } })).toBe(false);
  });

  function Casca() {
    useAreaVisivel();
    return createElement("div", { "data-rolagem-app": "" });
  }

  it("no app, teclado fechado e a página rolada: volta ao alto (só a área do app rola)", async () => {
    const rolar = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    const caixa = document.createElement("div");
    document.body.appendChild(caixa);
    await act(async () => { root = createRoot(caixa); root.render(createElement(Casca)); });
    rolar.mockClear();
    Object.defineProperty(window, "scrollY", { configurable: true, value: 312 });
    await act(async () => { window.dispatchEvent(new Event("resize")); });
    expect(rolar).toHaveBeenCalledWith(0, 0);
  });

  it("a tela que fecha logo depois do foco cancela a conferência pendente", async () => {
    const rolar = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    const caixa = document.createElement("div");
    document.body.appendChild(caixa);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      await act(async () => { root = createRoot(caixa); root.render(createElement(Casca)); });
      const antes = vi.getTimerCount();
      await act(async () => { document.dispatchEvent(new Event("focusin")); document.dispatchEvent(new Event("focusout")); });
      expect(vi.getTimerCount()).toBe(antes + 2);
      Object.defineProperty(window, "scrollY", { configurable: true, value: 312 });
      act(() => root?.unmount()); root = null;
      document.body.appendChild(Object.assign(document.createElement("div"), { id: "outra" })).setAttribute("data-rolagem-app", "");
      vi.advanceTimersByTime(1000);
      expect(rolar).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });

  it("com um campo de texto em foco e o teclado aberto, não mexe (o iPhone mostra o campo acima do teclado)", async () => {
    const rolar = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    Object.defineProperty(window, "visualViewport", { configurable: true, value: Object.assign(new EventTarget(), { height: 400, offsetTop: 300, scale: 1 }) });
    try {
      const caixa = document.createElement("div");
      document.body.appendChild(caixa);
      const campo = document.createElement("textarea");
      document.body.appendChild(campo);
      campo.focus();
      await act(async () => { root = createRoot(caixa); root.render(createElement(Casca)); });
      Object.defineProperty(window, "scrollY", { configurable: true, value: 300 });
      await act(async () => { window.dispatchEvent(new Event("resize")); });
      expect(rolar).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(window, "visualViewport", { configurable: true, value: undefined });
    }
  });
});
