// @vitest-environment happy-dom
/**
 * ISS por município (anotações 01/12, B) — a tabela nos Dados fiscais: lista vazia explica o padrão; incluir manda a
 * regra; editar abre o formulário preenchido; erro do servidor aparece; tirar pergunta (confirmação da casa) antes.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let caixa: HTMLDivElement | null = null;
let lista: any[] = [];
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
let respostaGravar: { status: number; corpo: unknown } = { status: 201, corpo: { id: "m9" } };

beforeEach(() => {
  lista = []; chamadas.length = 0; respostaGravar = { status: 201, corpo: { id: "m9" } };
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
async function montar() {
  const { IssMunicipios } = await import("@/components/fiscal/iss-municipios");
  const { Avisos } = await import("@/components/ui/avisos");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement("div", null, createElement(IssMunicipios), createElement(Avisos))); });
  await esperar();
}

describe("ISS por município (tela)", () => {
  it("vazia explica o padrão; incluir manda a regra; erro do servidor aparece e o formulário fica", async () => {
    await montar();
    // FIN-80: o vazio é curto; o que vale sem cidade na tabela está na (i)
    expect(txt($("[data-sem-municipios]"))).toBe("Nenhuma cidade cadastrada.");
    await clicar($("[data-incluir-municipio]"));
    await digitar($("[data-campo-cidade]"), "Campinas");
    await escolher($("[data-campo-uf]"), "SP");
    await digitar($("[data-campo-aliquota-iss]"), "2,5");
    await clicar($("[data-campo-iss-retido]"));
    await clicar($('[data-campo-federal="retCsll"]'));
    respostaGravar = { status: 409, corpo: { erro: "Campinas/SP já está na tabela: edite a linha dela." } };
    await clicar($("[data-salvar-municipio]"));
    expect(txt($("[data-erro-municipio]"))).toBe("Campinas/SP já está na tabela: edite a linha dela.");
    expect($("[data-form-municipio]")).toBeTruthy();
    const post = chamadas.find((c) => c.metodo === "POST")!;
    expect(post.url).toBe("/api/fiscal/iss-municipios");
    expect(post.corpo).toMatchObject({ cidade: "Campinas", uf: "SP", aliquotaISS: "2,5", issRetido: true, retCsll: true, retIr: false });
    // 17/12, item 2: a exceção começa desmarcada (o ISS é devido no município do prestador)
    expect(post.corpo.issDevidoNoLocal).toBe(false);

    respostaGravar = { status: 201, corpo: { id: "m1" } };
    lista = [{ id: "m1", cidade: "Campinas", uf: "SP", aliquotaISS: 2.5, issRetido: true, retIr: false, retPis: false, retCofins: false, retCsll: true, retInss: false, observacao: null }];
    await clicar($("[data-salvar-municipio]"));
    expect($("[data-form-municipio]")).toBeNull();
    expect(txt($('[data-municipio="Campinas/SP"] [data-resumo-regra]'))).toBe("ISS 2,5% retido · retém CSLL");
  });

  it("editar abre preenchido e grava por PUT; tirar pergunta antes (cancelar não apaga)", async () => {
    lista = [{ id: "m1", cidade: "Santos", uf: "SP", aliquotaISS: null, issRetido: false, retIr: true, retPis: false, retCofins: false, retCsll: false, retInss: false, observacao: "Lei 1" }];
    await montar();
    await clicar($("[data-editar-municipio]"));
    expect($<HTMLInputElement>("[data-campo-cidade]")!.value).toBe("Santos");
    expect($<HTMLInputElement>('[data-campo-federal="retIr"]')!.checked).toBe(true);
    respostaGravar = { status: 200, corpo: { ok: true } };
    await clicar($("[data-salvar-municipio]"));
    expect(chamadas.find((c) => c.metodo === "PUT")!.url).toBe("/api/fiscal/iss-municipios/m1");

    await clicar($("[data-tirar-municipio]"));
    expect(txt($("[data-confirmacao]"))).toContain("Tirar Santos/SP da tabela?");
    await clicar([...document.querySelectorAll("[data-confirmacao] button")].find((b) => txt(b) === "Cancelar"));
    expect(chamadas.some((c) => c.metodo === "DELETE")).toBe(false);
    await clicar($("[data-tirar-municipio]"));
    await clicar([...document.querySelectorAll("[data-confirmacao] button")].find((b) => txt(b) === "Tirar da tabela"));
    expect(chamadas.find((c) => c.metodo === "DELETE")!.url).toBe("/api/fiscal/iss-municipios/m1");
  });

  it("atalho do cadastro de serviço (#iss-municipios): a seção tem a âncora e a tela rola até ela; sem a âncora, não rola", async () => {
    const rolou: Element[] = [];
    const antes = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) { rolou.push(this); };
    try {
      window.history.replaceState(null, "", "/configuracoes?aba=financeiro&secao=dados-fiscais#iss-municipios");
      await montar();
      const secao = $("[data-iss-municipios]")!;
      expect(secao.id).toBe("iss-municipios");
      expect(rolou).toEqual([secao]);
      act(() => root!.unmount()); caixa?.remove(); rolou.length = 0;
      window.history.replaceState(null, "", "/configuracoes?aba=financeiro&secao=dados-fiscais");
      await montar();
      expect(rolou).toEqual([]);
    } finally {
      Element.prototype.scrollIntoView = antes;
      window.history.replaceState(null, "", "/");
    }
  });

  it("17/12, item 2: a regra de incidência fica à vista; a exceção \"ISS devido no local\" vai no salvar e aparece no resumo", async () => {
    await montar();
    expect(txt($("[data-regra-incidencia]"))).toContain("Onde o ISS é devido: no município do prestador (regra geral da LC 116, art. 3º).");
    await clicar($("[data-incluir-municipio]"));
    await digitar($("[data-campo-cidade]"), "Goiânia");
    await escolher($("[data-campo-uf]"), "GO");
    await clicar($("[data-campo-iss-devido-no-local]"));
    respostaGravar = { status: 201, corpo: { id: "m2" } };
    lista = [{ id: "m2", cidade: "Goiânia", uf: "GO", aliquotaISS: null, issRetido: false, issDevidoNoLocal: true, retIr: false, retPis: false, retCofins: false, retCsll: false, retInss: false, observacao: null }];
    await clicar($("[data-salvar-municipio]"));
    expect(chamadas.find((c) => c.metodo === "POST")!.corpo).toMatchObject({ cidade: "Goiânia", uf: "GO", issDevidoNoLocal: true });
    expect(txt($('[data-municipio="Goiânia/GO"] [data-resumo-regra]'))).toBe("ISS do serviço · sem retenção federal · ISS devido no local");
    // editar abre com a caixa marcada
    await clicar($("[data-editar-municipio]"));
    expect($<HTMLInputElement>("[data-campo-iss-devido-no-local]")!.checked).toBe(true);
  });
});
