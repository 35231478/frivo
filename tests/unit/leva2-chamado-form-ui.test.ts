// @vitest-environment happy-dom
/**
 * Leva 2 — I14: o formulário de chamado do portal COMPRIME as fotos (reduzirImagem) antes de
 * enviar — uma foto de celular com vários MB vira um JPEG reduzido, e é o reduzido que vai no POST.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { abrirBusca, escolherNaBusca, opcoesDaBusca, valorDaBusca } from "../util/busca-select";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/lib/imagem-cliente", () => ({
  FOTO_GALERIA: { ladoMax: 1280, qualidade: 0.8 },
  reduzirImagem: vi.fn(async () => ({ imagem: { dataUrl: "data:image/jpeg;base64,REDUZIDA", largura: 10, altura: 10, bytes: 42 }, qualidade: "BOA" })),
}));

const flush = async () => { for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };

let caixa: HTMLElement;
let root: Root;
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  caixa = document.createElement("div"); document.body.appendChild(caixa);
});
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); });

describe("I14 — chamado-form comprime as fotos antes de enviar", () => {
  it("usa reduzirImagem e envia o data URL reduzido, não o arquivo original", async () => {
    const { ChamadoForm } = await import("@/components/portal/chamado-form");
    const { reduzirImagem } = await import("@/lib/imagem-cliente");

    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "os-x" }), { status: 201, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    root = createRoot(caixa);
    await act(async () => { root.render(createElement(ChamadoForm, { unidades: [], equipamentos: [], tiposProblema: [] })); });

    const input = caixa.querySelector('input[type="file"]') as HTMLInputElement;
    Object.defineProperty(input, "files", { configurable: true, value: [new File([new Uint8Array(1024)], "foto-celular.jpg", { type: "image/jpeg" })] });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await flush();
    expect(reduzirImagem).toHaveBeenCalled();

    const textarea = caixa.querySelector("textarea") as HTMLTextAreaElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(textarea), "value")?.set;
      setter?.call(textarea, "Problema no equipamento da sala 2");
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    });

    await act(async () => { caixa.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    await flush();

    expect(fetchMock).toHaveBeenCalled();
    const corpo = JSON.parse((fetchMock.mock.calls[0] as any)[1].body);
    expect(corpo.fotos).toHaveLength(1);
    expect(corpo.fotos[0].conteudo).toBe("data:image/jpeg;base64,REDUZIDA"); // o reduzido, não o original
    expect(corpo.fotos[0].tamanho).toBe(42);
  });

  it("varredura 23/12: passa de 6 fotos e avisa quantas não entraram", async () => {
    const { ChamadoForm } = await import("@/components/portal/chamado-form");
    root = createRoot(caixa);
    await act(async () => { root.render(createElement(ChamadoForm, { unidades: [], equipamentos: [], tiposProblema: [] })); });
    const input = caixa.querySelector('input[type="file"]') as HTMLInputElement;
    const fotos = Array.from({ length: 8 }, (_, i) => new File([new Uint8Array(8)], `f${i}.jpg`, { type: "image/jpeg" }));
    Object.defineProperty(input, "files", { configurable: true, value: fotos });
    await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });
    await flush(); await flush();
    expect(caixa.querySelectorAll("form img")).toHaveLength(6);
    expect(caixa.textContent).toContain("Até 6 fotos por chamado. 2 fotos não entraram.");
  });

  it("varredura 23/12: com mais de um local, o chamado não sai sem o local; com um só, sai", async () => {
    const { ChamadoForm } = await import("@/components/portal/chamado-form");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "os-x" }), { status: 201, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    const enviar = async () => {
      const textarea = caixa.querySelector("textarea") as HTMLTextAreaElement;
      await act(async () => {
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(textarea), "value")!.set!.call(textarea, "Split pingando no piso");
        textarea.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await act(async () => { caixa.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
      await flush();
    };
    const unidades = [{ id: "u1", nome: "Matriz" }, { id: "u2", nome: "Filial Norte" }];
    root = createRoot(caixa);
    await act(async () => { root.render(createElement(ChamadoForm, { unidades, equipamentos: [], tiposProblema: [] })); });
    await enviar();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(caixa.textContent).toContain("Escolha o local.");
    await escolherNaBusca(caixa.querySelector("[data-unidade]"), "u2");
    await enviar();
    expect(JSON.parse((fetchMock.mock.calls[0] as any)[1].body).unidadeId).toBe("u2");
    await act(async () => root.unmount());
    fetchMock.mockClear();
    root = createRoot(caixa);
    await act(async () => { root.render(createElement(ChamadoForm, { unidades: [unidades[0]], equipamentos: [], tiposProblema: [] })); });
    await enviar();
    expect(JSON.parse((fetchMock.mock.calls[0] as any)[1].body).unidadeId).toBe("u1");
  });

  it("trocar de unidade limpa o equipamento escolhido (um não pertence à outra)", async () => {
    const { ChamadoForm } = await import("@/components/portal/chamado-form");
    const unidades = [{ id: "u1", nome: "Matriz" }, { id: "u2", nome: "Filial Norte" }];
    const equipamentos = [
      { id: "e1", nome: "Split sala 1", unidadeId: "u1" },
      { id: "e2", nome: "Split recepção", unidadeId: "u2" },
    ];
    root = createRoot(caixa);
    await act(async () => { root.render(createElement(ChamadoForm, { unidades, equipamentos, tiposProblema: [] } as never)); });
    await flush();

    await escolherNaBusca(caixa.querySelector("[data-unidade]"), "u1");
    await flush();
    await escolherNaBusca(caixa.querySelector("[data-equipamento]"), "e1");
    await flush();
    expect(valorDaBusca(caixa.querySelector("[data-equipamento]"), "equipamento")).toBe("e1");

    // a Filial Norte não tem o split da Matriz: a escolha anterior não pode ficar pendurada
    await escolherNaBusca(caixa.querySelector("[data-unidade]"), "u2");
    await flush();
    expect(valorDaBusca(caixa.querySelector("[data-equipamento]"), "equipamento")).toBe("");
    expect(opcoesDaBusca(await abrirBusca(caixa.querySelector("[data-equipamento]"), "equipamento")))
      .toEqual(["Split recepção"]);

    // e voltando para a Matriz o campo continua vazio: a escolha foi apagada, não escondida
    await escolherNaBusca(caixa.querySelector("[data-unidade]"), "u1");
    await flush();
    expect(valorDaBusca(caixa.querySelector("[data-equipamento]"), "equipamento")).toBe("");
  });

  it("caçada do portal P-3: dois envios seguidos (o segundo antes de a página do chamado abrir) criam UM chamado", async () => {
    const { ChamadoForm } = await import("@/components/portal/chamado-form");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "os-x" }), { status: 201, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    root = createRoot(caixa);
    await act(async () => { root.render(createElement(ChamadoForm, { unidades: [], equipamentos: [], tiposProblema: [] })); });
    const textarea = caixa.querySelector("textarea") as HTMLTextAreaElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(textarea), "value")?.set?.call(textarea, "Ar da recepção pingando");
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const form = caixa.querySelector("form")!;
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    await flush();
    // e depois do sucesso, com a navegação ainda a caminho, o botão continua travado
    await act(async () => { form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((caixa.querySelector("[data-enviar-chamado]") as HTMLButtonElement).disabled).toBe(true);
  });

  it("erro do servidor destrava: o segundo envio vai", async () => {
    const { ChamadoForm } = await import("@/components/portal/chamado-form");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ erro: "Fora do ar" }), { status: 500, headers: { "content-type": "application/json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "os-y" }), { status: 201, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    root = createRoot(caixa);
    await act(async () => { root.render(createElement(ChamadoForm, { unidades: [], equipamentos: [], tiposProblema: [] })); });
    const textarea = caixa.querySelector("textarea") as HTMLTextAreaElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(textarea), "value")?.set?.call(textarea, "Ar da recepção pingando");
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const form = caixa.querySelector("form")!;
    await act(async () => { form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    await flush();
    await act(async () => { form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
