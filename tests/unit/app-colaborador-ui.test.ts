// @vitest-environment happy-dom
/**
 * Página "App do colaborador" (Equipes): as 8 chaves em 3 seções, os sub-itens da marca d'água que
 * aparecem só com ela ligada, e o salvar que manda as colunas app* para /api/configuracoes.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { CONFIG_APP_PADRAO } from "@/lib/tecnico/config-app";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }) }));

let root: Root; let caixa: HTMLDivElement;
let fetchFalso: ReturnType<typeof vi.fn>;

beforeEach(() => {
  refresh.mockClear();
  fetchFalso = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } }));
  vi.stubGlobal("fetch", fetchFalso);
});
afterEach(() => { if (root) act(() => root.unmount()); caixa?.remove(); vi.unstubAllGlobals(); });

const $ = <T extends Element = HTMLElement>(s: string) => caixa.querySelector(s) as T | null;
const $$ = (s: string) => [...caixa.querySelectorAll(s)] as HTMLElement[];
const esperar = async () => { for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); }); };
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
/** O switch (role=switch) do toggle cujo rótulo contém o texto. */
const switchDe = (texto: string): HTMLButtonElement | null => ($$("label").find((l) => l.textContent?.includes(texto))?.querySelector("button[role=switch]") ?? null) as HTMLButtonElement | null;

async function montar(inicial = CONFIG_APP_PADRAO) {
  // Os avisos primeiro: a tela e a faixa de toasts têm de usar o MESMO módulo
  const { Avisos } = await import("@/components/ui/avisos");
  const { AppColaboradorClient } = await import("@/components/equipes/app-colaborador-client");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement("div", null, createElement(AppColaboradorClient, { inicial }), createElement(Avisos))); });
  await esperar();
}

describe("Página App do colaborador", () => {
  it("as 3 seções e os 6 toggles principais estão na tela; os contatos do cliente, fixos fora do app", async () => {
    await montar();
    expect(caixa.textContent).toContain("Privacidade e comercial");
    expect(caixa.textContent).toContain("Execução e prova");
    expect(caixa.textContent).toContain("Dispositivo");
    for (const rotulo of [
      "Exibir dados do cliente no app", "Esconder valor de produtos e serviços",
      "Marca d'água nas fotos", "Foto somente pela câmera",
      "Campo de conclusão obrigatório", "Apenas um dispositivo ativo por colaborador",
    ]) expect(switchDe(rotulo), rotulo).toBeTruthy();
    // App de campo, item 2 (19/12): a chave saiu; fica a linha fixa
    expect(switchDe("Exibir contatos do cliente no app")).toBeFalsy();
    expect($("[data-contatos-fora-do-app]")!.textContent).toBe("Telefone, e-mail e WhatsApp do cliente não aparecem no app do colaborador. O escritório continua vendo.");
  });

  it("os sub-itens da marca d'água só aparecem com ela ligada", async () => {
    await montar(); // marcaDagua ligada por padrão
    expect($("[data-marca-dagua-itens]")).not.toBeNull();
    expect($("[data-marca-dagua-itens]")!.textContent).toContain("Data e hora");
    expect(switchDe("Identificador da OS")).toBeTruthy();
    await clicar(switchDe("Marca d'água nas fotos")); // desliga
    expect($("[data-marca-dagua-itens]")).toBeNull();
  });

  it("Salvar manda as colunas app* para /api/configuracoes (PUT), com a mudança feita", async () => {
    await montar();
    await clicar(switchDe("Esconder valor de produtos e serviços")); // true → false
    await clicar(switchDe("Foto somente pela câmera")); // false → true
    await clicar($("[data-salvar]"));
    expect(fetchFalso).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFalso.mock.calls[0];
    expect(url).toBe("/api/configuracoes");
    expect(init.method).toBe("PUT");
    // 41ª volta: vai junto o que a tela abriu, para conferir se outra pessoa mudou
    const { antes, ...corpo } = JSON.parse(init.body);
    expect(Object.keys(antes)).toEqual(expect.arrayContaining(Object.keys(corpo)));
    expect(corpo).toMatchObject({ appEsconderValores: false, appFotoSomenteCamera: true, appUmDispositivo: true, appExibirDadosCliente: true });
    // só colunas app* no corpo (não vaza id/empresaId)
    expect(Object.keys(corpo).every((k) => k.startsWith("app"))).toBe(true);
    // Leva 4B: o aviso de gravação deixou de ser uma faixa fixa na página e passou a ser o toast padrão
    expect($("[data-sucesso]")).toBeNull();
    expect($$("[data-toast='sucesso'] [data-toast-texto]").map((t) => t.textContent)).toEqual(["Preferências do app salvas."]);
    expect(refresh).toHaveBeenCalled();
  });

  it("T2: 'Fotos gerais por OS' junto da câmera (padrão 60): fora de 1 a 300 avisa e não salva; vale o número digitado", async () => {
    await montar();
    const campo = $<HTMLInputElement>("[data-input-fotos-gerais]")!;
    expect(campo.value).toBe("60");
    const digitar = async (v: string) => {
      await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(campo, v); campo.dispatchEvent(new Event("input", { bubbles: true })); });
      await esperar();
    };
    await digitar("0");
    expect($("[data-fotos-gerais-invalido]")!.textContent).toBe("Use de 1 a 300 fotos.");
    expect($<HTMLButtonElement>("[data-salvar]")!.disabled).toBe(true);
    await digitar("40");
    expect($("[data-fotos-gerais-invalido]")).toBeNull();
    await clicar($("[data-salvar]"));
    expect(JSON.parse(fetchFalso.mock.calls[0][1].body)).toMatchObject({ appFotosGeraisLimite: 40 });
  });
});
