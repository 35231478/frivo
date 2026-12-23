// @vitest-environment happy-dom
/**
 * CF-01 (decisão do Edione, 17/12), na tela do cadastro de cliente: os campos que a empresa exige (Configurações ›
 * Preferências) aparecem como obrigatórios e o salvar não manda sem eles (o servidor confere de novo:
 * tests/unit/cf01-cliente-obrigatorios-pg). Desligado, nada muda.
 */
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { camposExigidos, faltandoNoCliente, resumoFaltando } from "@/lib/clientes/campos-obrigatorios";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/components/ui/avisos", async (orig) => ({ ...(await orig<typeof import("@/components/ui/avisos")>()), toast: () => {} }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(), usePathname: () => "/",
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, back: () => {} }),
}));

let rotas: Record<string, { status?: number; corpo: unknown }> = {};
let chamadas: { metodo: string; url: string; corpo?: any }[] = [];
let root: Root; let caixa: HTMLDivElement;
const flush = async () => { for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const $ = <T extends Element = HTMLElement>(sel: string) => caixa.querySelector(sel) as T | null;
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
async function clicar(el: Element | null | undefined) { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await flush(); }
async function digitar(el: Element | null, v: string) {
  expect(el).toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await flush();
}
/** O rótulo do campo tem o asterisco de obrigatório? */
const obrigatorio = (nome: string) => !!$(`[data-campo-nome="${nome}"] label span[aria-hidden]`);
const erroDe = (nome: string) => txt($(`[data-campo-nome="${nome}"] [data-erro-campo]`));

async function montar() {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { ClienteForm } = await import("@/components/forms/cliente-form");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(ClienteForm, {}) })); });
  await flush();
}

beforeEach(() => {
  rotas = {}; chamadas = [];
  globalThis.fetch = vi.fn(async (u: any, init?: RequestInit) => {
    const metodo = (init?.method ?? "GET").toUpperCase();
    const url = String(u);
    chamadas.push({ metodo, url, corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
    const r = rotas[`${metodo} ${url}`];
    return new Response(JSON.stringify(r?.corpo ?? {}), { status: r?.status ?? 200, headers: { "Content-Type": "application/json" } });
  }) as any;
});
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); document.body.innerHTML = ""; });

describe("CF-01: a regra pura (a mesma no servidor e na tela)", () => {
  it("cada preferência exige o seu campo; desligada ou ausente, nenhum", () => {
    expect([...camposExigidos({ clienteEmailObrigatorio: true, clienteWhatsappObrigatorio: true, clienteTelefoneObrigatorio: true, clienteCepObrigatorio: true })])
      .toEqual(["email", "celular", "telefone", "cep"]);
    expect(camposExigidos({ clienteEmailObrigatorio: false }).size).toBe(0);
    expect(camposExigidos(null).size).toBe(0);
  });

  it("vazio ou só espaços falta; parcial só confere o que veio", () => {
    const prefs = { clienteEmailObrigatorio: true, clienteCepObrigatorio: true };
    expect(faltandoNoCliente(prefs, { email: "  ", cep: "01310-100" })).toEqual({ email: "Informe o e-mail: obrigatório nas preferências da empresa." });
    expect(faltandoNoCliente(prefs, { celular: "1" }, { parcial: true })).toEqual({});
    expect(faltandoNoCliente(prefs, { cep: null }, { parcial: true })).toEqual({ cep: "Informe o CEP: obrigatório nas preferências da empresa." });
    expect(resumoFaltando(faltandoNoCliente({ ...prefs, clienteTelefoneObrigatorio: true }, {})))
      .toBe("Informe o e-mail, o telefone e o CEP: obrigatório nas preferências da empresa.");
  });
});

describe("CF-01: o formulário do cliente", () => {
  it("ligadas: os campos ganham o asterisco e o salvar não manda sem eles; preenchidos, manda", async () => {
    const assign = vi.spyOn(window.location, "assign").mockImplementation(() => {});
    onTestFinished(() => assign.mockRestore());
    rotas["GET /api/configuracoes"] = { corpo: { clienteEmailObrigatorio: true, clienteWhatsappObrigatorio: true, clienteTelefoneObrigatorio: true, clienteCepObrigatorio: true } };
    rotas["POST /api/clientes"] = { status: 201, corpo: { id: "novo" } };
    await montar();
    for (const c of ["email", "celular", "telefone", "cep"]) expect(obrigatorio(c)).toBe(true);
    await digitar($('input[name="cpfCnpj"]'), "11.222.333/0001-81");
    await digitar($('input[name="nomeFantasia"]'), "Clínica Nova");
    await clicar($("[data-salvar-cliente]"));
    expect(chamadas.some((c) => c.metodo === "POST")).toBe(false);
    expect(erroDe("email")).toBe("Informe o e-mail: obrigatório nas preferências da empresa.");
    expect(erroDe("celular")).toBe("Informe o celular (WhatsApp): obrigatório nas preferências da empresa.");
    expect(erroDe("telefone")).toBe("Informe o telefone: obrigatório nas preferências da empresa.");
    expect(erroDe("cep")).toBe("Informe o CEP: obrigatório nas preferências da empresa.");

    await digitar($('input[name="email"]'), "contato@clinica.ficticio");
    await digitar($('input[name="celular"]'), "(62) 98888-7777");
    await digitar($('input[name="telefone"]'), "(62) 3333-4444");
    await digitar($('[data-campo-nome="cep"] input'), "74000-000");
    await clicar($("[data-salvar-cliente]"));
    const post = chamadas.find((c) => c.metodo === "POST" && c.url === "/api/clientes");
    expect(post?.corpo).toMatchObject({ email: "contato@clinica.ficticio", telefone: "(62) 3333-4444" });
  });

  it("desligadas: nenhum asterisco a mais e salva sem esses campos", async () => {
    const assign = vi.spyOn(window.location, "assign").mockImplementation(() => {});
    onTestFinished(() => assign.mockRestore());
    rotas["GET /api/configuracoes"] = { corpo: { clienteEmailObrigatorio: false } };
    rotas["POST /api/clientes"] = { status: 201, corpo: { id: "novo" } };
    await montar();
    for (const c of ["email", "celular", "telefone", "cep"]) expect(obrigatorio(c)).toBe(false);
    await digitar($('input[name="cpfCnpj"]'), "11.222.333/0001-81");
    await digitar($('input[name="nomeFantasia"]'), "Clínica Nova");
    await clicar($("[data-salvar-cliente]"));
    expect(chamadas.some((c) => c.metodo === "POST" && c.url === "/api/clientes")).toBe(true);
  });
});
