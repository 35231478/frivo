// @vitest-environment happy-dom
/**
 * Reajuste da tabela de preço e configuração da admissão: o que falta aparece de uma vez, em cada campo, com foco no
 * primeiro. As outras três telas (checklist de veículo, checklist do tipo de equipamento e régua) estão em
 * padronizacao-leva3-ui, d10-checklist-modelos-ui e regua-cobranca-ui.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/configuracoes", useSearchParams: () => new URLSearchParams(""),
}));

let root: Root | null = null;
let gravou: { url: string; corpo: any }[] = [];
let leitura: unknown = [];
let resposta: { status: number; corpo: unknown };
beforeEach(() => {
  gravou = []; resposta = { status: 200, corpo: { id: "x1", nome: "Novo", ativo: true } };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const grava = (init?.method ?? "GET") !== "GET";
    if (grava) gravou.push({ url: String(url), corpo: JSON.parse(String(init!.body)) });
    return new Response(JSON.stringify(grava ? resposta.corpo : leitura), { status: grava ? resposta.status : 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 40)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const campo = (n: string) => document.querySelector<HTMLElement>(`[data-campo-nome="${n}"]`);
const comErro = () => [...document.querySelectorAll("[data-campo-com-erro]")].map((e) => txt(e.querySelector("[id$='-erro']")));
const botao = (t: string) => [...document.querySelectorAll("button")].filter((b) => txt(b) === t).at(-1)!;
const clicar = async (b: HTMLElement) => { await act(async () => { b.click(); }); await esperar(); };
const digitar = async (el: HTMLInputElement | HTMLTextAreaElement, v: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const focoEm = (n: string) => campo(n)!.contains(document.activeElement);

async function montar(el: any) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes: {}, children: el } as any)); });
  await esperar();
}

describe("reajuste da tabela de preço", () => {
  it("sem valor, o campo acusa e nada vai ao servidor; na aplicação, o motivo acusa no campo dele", async () => {
    const { ModalReajuste } = await import("@/components/cadastros/editores/reajuste-tabela");
    await montar(createElement(ModalReajuste, { aberto: true, tabelaId: "t1", itemIds: [], onFechar: () => {}, onAplicado: () => {} }));
    await clicar(botao("Ver prévia"));
    expect(comErro()).toEqual(["Informe o valor do reajuste (diferente de zero)."]);
    expect(focoEm("valor")).toBe(true);
    expect(gravou).toEqual([]);
    await digitar(campo("valor")!.querySelector("input")!, "8,5");
    expect(comErro()).toEqual([]);
    resposta = { status: 200, corpo: { linhas: [{ descricao: "Item", antes: { valorFinal: 10 }, depois: { valorFinal: 10.85 } }] } };
    await clicar(botao("Ver prévia"));
    expect(gravou).toHaveLength(1);
    await clicar(document.querySelector<HTMLElement>("[data-aplicar-reajuste]")!);
    expect(comErro()[0]).toMatch(/^Informe o motivo do reajuste/);
    expect(focoEm("motivo")).toBe(true);
    expect(gravou).toHaveLength(1);
  });
});

describe("configuração da admissão", () => {
  const CFG = { contratoModelo: "", orientacoes: "", documentos: [{ id: "rg", rotulo: "RG", obrigatorio: true }], validadeDias: 7, experienciaDias: 45, experienciaProrrogacaoDias: 45, camposDesconhecidos: [] };
  it("documento sem nome e prazos fora do limite acusam juntos, cada um no seu campo, sem gravar", async () => {
    leitura = CFG;
    const { AdmissaoConfigClient } = await import("@/components/config/admissao-config-client");
    await montar(createElement(AdmissaoConfigClient));
    await digitar(campo("doc-rg")!.querySelector("input")!, "");
    await digitar(campo("validadeDias")!.querySelector("input")!, "0");
    await digitar(campo("experienciaDias")!.querySelector("input")!, "120");
    await clicar(document.querySelector<HTMLElement>("[data-salvar-config]")!);
    // antes, 120 dias eram gravados como 90 e o documento sem nome sumia, com o aviso de salvo
    expect(comErro()).toEqual(["Informe o nome do documento.", expect.stringContaining("Validade do link"), "Informe de 0 a 90 dias."]);
    expect(gravou).toEqual([]);
    await digitar(campo("doc-rg")!.querySelector("input")!, "RG");
    await digitar(campo("validadeDias")!.querySelector("input")!, "10");
    await digitar(campo("experienciaDias")!.querySelector("input")!, "30");
    resposta = { status: 200, corpo: { ...CFG, validadeDias: 10, experienciaDias: 30 } };
    await clicar(document.querySelector<HTMLElement>("[data-salvar-config]")!);
    expect(gravou[0].corpo).toMatchObject({ validadeDias: 10, experienciaDias: 30 });
  });
});
