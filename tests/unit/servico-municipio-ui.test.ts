// @vitest-environment happy-dom
/**
 * Impostos por cidade de prestação no serviço (Frente F, item 7) — o bloco no cadastro do serviço: serviço novo pede
 * para salvar antes; lista vazia explica; incluir manda a regra para a rota do serviço; erro do servidor aparece;
 * editar abre preenchido (PUT); tirar pergunta antes; nenhum botão é de envio de formulário.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let caixa: HTMLDivElement | null = null;
let lista: any[] = [];
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
let respostaGravar: { status: number; corpo: unknown } = { status: 201, corpo: { id: "r9" } };

beforeEach(() => {
  lista = []; chamadas.length = 0; respostaGravar = { status: 201, corpo: { id: "r9" } };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const metodo = init?.method ?? "GET";
    chamadas.push({ url, metodo, corpo: init?.body ? JSON.parse(String(init.body)) : null });
    if (metodo === "GET") return new Response(JSON.stringify(lista), { status: 200 });
    return new Response(JSON.stringify(respostaGravar.corpo), { status: respostaGravar.status });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); root = null; caixa = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null, v: string) {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
}
async function escolher(el: Element | null, v: string) {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("change", { bubbles: true })); });
}
async function montar(servicoId: string | null = "s1") {
  const { ServicoMunicipios } = await import("@/components/servicos/servico-municipios");
  const { Avisos } = await import("@/components/ui/avisos");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement("div", null, createElement(ServicoMunicipios, { servicoId }), createElement(Avisos))); });
  await esperar();
}

describe("Impostos por cidade de prestação (cadastro do serviço)", () => {
  it("serviço novo: pede para salvar antes e não lê nada", async () => {
    await montar(null);
    expect(txt($("[data-servico-municipios-novo]"))).toBe("Salve o serviço para incluir cidades com regra própria.");
    expect(chamadas).toEqual([]);
  });

  it("vazia explica; incluir manda a regra; erro do servidor aparece e o formulário fica; depois a linha aparece", async () => {
    await montar();
    expect(chamadas[0]).toMatchObject({ url: "/api/servicos/s1/municipios", metodo: "GET" });
    expect(txt($("[data-sem-cidades-servico]"))).toBe("Nenhuma cidade com regra própria.Vale o cadastro acima.");
    await clicar($("[data-incluir-cidade-servico]"));
    await digitar($("[data-campo-cidade-servico]"), "Goiânia");
    await escolher($("[data-campo-uf-servico]"), "GO");
    await digitar($("[data-campo-aliquota-servico]"), "2,5");
    await digitar($("[data-campo-codigo-servico]"), "14.01");
    // Como no Conta Azul: quem recolhe o ISS e se o INSS é retido nesta cidade
    expect(txt($("[data-campo-retido-servico]"))).toBe("PrestadorTomador (ISS retido)");
    await escolher($("[data-campo-retido-servico]"), "tomador");
    await escolher($("[data-campo-inss-servico]"), "sim");
    respostaGravar = { status: 409, corpo: { erro: "Goiânia/GO já está neste serviço: edite a linha dela." } };
    await clicar($("[data-salvar-cidade-servico]"));
    expect(txt($("[data-erro-cidade-servico]"))).toBe("Goiânia/GO já está neste serviço: edite a linha dela.");
    const post = chamadas.find((c) => c.metodo === "POST")!;
    expect(post.url).toBe("/api/servicos/s1/municipios");
    expect(post.corpo).toMatchObject({ cidade: "Goiânia", uf: "GO", aliquotaISS: "2,5", codigoMunicipal: "14.01", issRetido: true, retInss: true, issDevidoNoLocal: false });

    respostaGravar = { status: 201, corpo: { id: "r1" } };
    lista = [{ id: "r1", cidade: "Goiânia", uf: "GO", chave: "GO|goiania", aliquotaISS: 2.5, issRetido: true, issDevidoNoLocal: false, codigoMunicipal: "14.01", observacao: null }];
    await clicar($("[data-salvar-cidade-servico]"));
    expect($("[data-form-cidade-servico]")).toBeNull();
    expect(txt($('[data-cidade-servico="Goiânia/GO"] [data-resumo-cidade-servico]'))).toBe("ISS 2,5% retido · código 14.01");
  });

  it("editar abre preenchido e grava por PUT; tirar pergunta antes (cancelar não apaga); botões não enviam formulário", async () => {
    lista = [{ id: "r1", cidade: "Anápolis", uf: "GO", chave: "GO|anapolis", aliquotaISS: null, issRetido: false, issDevidoNoLocal: true, codigoMunicipal: null, observacao: "Lei 1" }];
    await montar();
    expect([...document.querySelectorAll("button")].every((b) => b.type === "button")).toBe(true);
    await clicar($("[data-editar-cidade-servico]"));
    expect($<HTMLInputElement>("[data-campo-cidade-servico]")!.value).toBe("Anápolis");
    expect($<HTMLInputElement>("[data-campo-local-servico]")!.checked).toBe(true);
    respostaGravar = { status: 200, corpo: { ok: true } };
    await clicar($("[data-salvar-cidade-servico]"));
    expect(chamadas.find((c) => c.metodo === "PUT")!.url).toBe("/api/servicos/s1/municipios/r1");

    await clicar($("[data-tirar-cidade-servico]"));
    expect(txt($("[data-confirmacao]"))).toContain("Remover Anápolis/GO deste serviço?");
    await clicar([...document.querySelectorAll("[data-confirmacao] button")].find((b) => txt(b) === "Cancelar"));
    expect(chamadas.some((c) => c.metodo === "DELETE")).toBe(false);
    await clicar($("[data-tirar-cidade-servico]"));
    await clicar([...document.querySelectorAll("[data-confirmacao] button")].find((b) => txt(b) === "Remover do serviço"));
    expect(chamadas.find((c) => c.metodo === "DELETE")!.url).toBe("/api/servicos/s1/municipios/r1");
  });
});
