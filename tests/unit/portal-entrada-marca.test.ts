// @vitest-environment happy-dom
/**
 * Varredura do cliente (23/12): a entrada do portal com a marca da EMPRESA. O convite e a nova senha sabem a empresa pelo
 * link; a entrada, o "Esqueci minha senha" e o "Sair" usam a lembrada no aparelho; sem nenhuma, a tela fica sem marca.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";

const pote = new Map<string, string>();
const gravados: { nome: string; valor: string; opcoes: Record<string, unknown> }[] = [];
let foraDaRequisicao = false;
vi.mock("next/headers", () => ({
  // fora da requisição, o Next lança na chamada, antes da promessa
  cookies: () => {
    if (foraDaRequisicao) throw new Error("fora de uma requisição");
    return Promise.resolve({
      get: (n: string) => (pote.has(n) ? { value: pote.get(n) } : undefined),
      set: (nome: string, valor: string, opcoes: Record<string, unknown>) => { gravados.push({ nome, valor, opcoes }); pote.set(nome, valor); },
    });
  },
}));
const marcas: Record<string, { empresaNome: string; logo: string | null; cor: string; boasVindas: null }> = {
  polar: { empresaNome: "Polar Climatização", logo: "/polar.png", cor: "#000000", boasVindas: null },
  semlogo: { empresaNome: "Clima Ltda", logo: null, cor: "#000000", boasVindas: null },
  vazia: { empresaNome: "", logo: null, cor: "#000000", boasVindas: null },
};
vi.mock("@/lib/portal-server", () => ({ getPortalBranding: async (id: string) => { if (id === "cai") throw new Error("banco"); return marcas[id] ?? marcas.vazia; } }));
const login = vi.fn(async () => ({}));
const entrarDireto = vi.fn(async (_email: string, _senha: string) => false);
const ir = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock("@/app/(portal)/portal/actions", () => ({ portalLogin: () => login(), portalLogout: vi.fn(), entrarComASenhaCriada: (...a: [string, string]) => entrarDireto(...a) }));
vi.mock("next/navigation", () => ({ useRouter: () => ir, useSearchParams: () => new URLSearchParams("token=t") }));

const lembrada = () => import("@/lib/portal/empresa-lembrada");
const entrada = () => import("@/lib/portal/empresa-da-entrada");

let caixa: HTMLElement; let root: Root;
const montar = async (el: Parameters<Root["render"]>[0]) => { root = createRoot(caixa); await act(async () => { root.render(el); }); };
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  pote.clear(); gravados.length = 0; foraDaRequisicao = false; sessionStorage.clear();
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = undefined as unknown as Root;
});
afterEach(async () => { if (root) await act(async () => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

describe("de que empresa é a entrada", () => {
  it("a do link vence a lembrada; sem link, a lembrada; sem nenhuma, null", async () => {
    const { marcaDaEntrada } = await entrada();
    expect(await marcaDaEntrada()).toBeNull();
    pote.set("frivo.portal-empresa", "polar");
    expect(await marcaDaEntrada()).toEqual({ nome: "Polar Climatização", logo: "/polar.png" });
    expect(await marcaDaEntrada("semlogo")).toEqual({ nome: "Clima Ltda", logo: null });
  });
  it("cookie adulterado, empresa sem nome, banco fora e fora de requisição: sem marca, nunca erro", async () => {
    const { marcaDaEntrada } = await entrada();
    for (const v of ["../x", "a b", "x".repeat(41), "vazia", "cai", "naoexiste"]) { pote.set("frivo.portal-empresa", v); expect(await marcaDaEntrada(), v).toBeNull(); }
    foraDaRequisicao = true;
    expect(await marcaDaEntrada()).toBeNull();
  });
  it("quem entra deixa só o id da empresa, num cookie que a página não lê e que só vai ao portal", async () => {
    const { lembrarEmpresaDoPortal } = await lembrada();
    await lembrarEmpresaDoPortal("polar");
    expect(gravados).toHaveLength(1);
    expect(gravados[0]).toMatchObject({ nome: "frivo.portal-empresa", valor: "polar", opcoes: { httpOnly: true, sameSite: "lax", path: "/portal" } });
    await lembrarEmpresaDoPortal(undefined); await lembrarEmpresaDoPortal("a;b");
    expect(gravados).toHaveLength(1);
    foraDaRequisicao = true;
    await expect(lembrarEmpresaDoPortal("polar")).resolves.toBeUndefined();
  });
});

describe("a moldura", () => {
  const html = async (marca?: { nome: string; logo: string | null } | null) => {
    const { PortalEntrada } = await import("@/components/portal/portal-entrada");
    return renderToStaticMarkup(createElement(PortalEntrada, { marca, children: "x" }));
  };
  it("com o logo, o logo; sem logo, o nome; sem empresa, só Portal do cliente; o Frivo nunca", async () => {
    expect(await html({ nome: "Polar", logo: "/polar.png" })).toContain('src="/polar.png" alt="Polar"');
    expect(await html({ nome: "Clima Ltda", logo: null })).toContain("Clima Ltda");
    const sem = await html(null);
    expect(sem).toContain("Portal do cliente");
    for (const h of [sem, await html({ nome: "Polar", logo: "/polar.png" })]) expect(h).not.toMatch(/frivo/i);
  });
});

describe("os formulários", () => {
  const $ = (s: string) => caixa.querySelector(s) as HTMLElement | null;
  it("o login mostra a senha pelo botão de 44 px", async () => {
    const { PortalLoginForm } = await import("@/components/portal/portal-login-form");
    await montar(createElement(PortalLoginForm));
    const senha = $("input[name='senha']") as HTMLInputElement;
    expect(senha.type).toBe("password");
    const b = $("[data-mostrar-senha]")!;
    expect(b.className).toContain("w-11 h-11");
    await act(async () => { b.click(); });
    expect(($("input[name='senha']") as HTMLInputElement).type).toBe("text");
    expect(b.getAttribute("aria-label")).toBe("Ocultar senha");
  });
  const criarSenha = async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
    const { PortalDefinirSenhaForm } = await import("@/components/portal/portal-definir-senha-form");
    await montar(createElement(PortalDefinirSenhaForm, { convite: { nome: "Vera Souza" }, email: "vera@colegio.exemplo" }));
    for (const c of Array.from(caixa.querySelectorAll("input[type='password']")) as HTMLInputElement[]) await act(async () => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(c), "value")!.set!.call(c, "Senha@123");
      c.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { $("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  };
  it("a senha criada já entra no portal, sem digitar de novo; sem rede na entrada, fica o botão Entrar", async () => {
    entrarDireto.mockResolvedValueOnce(true);
    await criarSenha();
    expect(entrarDireto).toHaveBeenCalledWith("vera@colegio.exemplo", "Senha@123");
    expect(ir.replace).toHaveBeenCalledWith("/portal/dashboard");
    expect(caixa.textContent).not.toContain("Senha criada.");
    expect(($("button[type='submit']") as HTMLButtonElement).disabled).toBe(true);
    await act(async () => root.unmount());
    ir.replace.mockClear();
    entrarDireto.mockRejectedValueOnce(new Error("sem rede"));
    await criarSenha();
    expect(ir.replace).not.toHaveBeenCalled();
    expect(caixa.textContent).toContain("Senha criada.");
    expect($("a[href='/portal/login']")!.textContent).toBe("Entrar");
  });
  it("a senha criada pelo link diz o e-mail de acesso e leva à entrada com ele preenchido", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
    const { PortalDefinirSenhaForm } = await import("@/components/portal/portal-definir-senha-form");
    await montar(createElement(PortalDefinirSenhaForm, { convite: { nome: "Vera Souza" }, email: "vera@colegio.exemplo" }));
    expect($("[data-email-de-acesso]")!.textContent).toBe("vera@colegio.exemplo");
    const campos = Array.from(caixa.querySelectorAll("input[type='password']")) as HTMLInputElement[];
    for (const c of campos) await act(async () => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(c), "value")!.set!.call(c, "Senha@123");
      c.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { $("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(caixa.textContent).toContain("Senha criada.");
    await act(async () => root.unmount());
    const { PortalLoginForm } = await import("@/components/portal/portal-login-form");
    await montar(createElement(PortalLoginForm));
    expect(($("input[name='email']") as HTMLInputElement).value).toBe("vera@colegio.exemplo");
  });
  it("o e-mail digitado na entrada segue para 'Esqueci minha senha' e volta para a entrada", async () => {
    const { PortalLoginForm } = await import("@/components/portal/portal-login-form");
    const { PortalEsqueciSenhaForm } = await import("@/components/portal/portal-esqueci-senha-form");
    await montar(createElement(PortalLoginForm));
    ($("input[name='email']") as HTMLInputElement).value = " joana@casa.exemplo ";
    const link = $("[data-esqueci-senha]")!;
    link.addEventListener("click", (e) => e.preventDefault());
    await act(async () => { link.click(); });
    await act(async () => root.unmount());
    await montar(createElement(PortalEsqueciSenhaForm));
    expect(($("input[type='email']") as HTMLInputElement).value).toBe("joana@casa.exemplo");
    await act(async () => root.unmount());
    await montar(createElement(PortalLoginForm));
    expect(($("input[name='email']") as HTMLInputElement).value).toBe("joana@casa.exemplo");
  });
});

describe("sem sessão, a entrada volta ao endereço pedido", () => {
  it("só tela do portal, sem a busca; Início, outro site e telas de entrada ficam com o login puro", async () => {
    const { loginComDestino } = await import("@/lib/portal/senha-provisoria");
    expect(loginComDestino("/portal/equipamentos/eq1?_rsc=abc")).toBe("/portal/login?destino=%2Fportal%2Fequipamentos%2Feq1");
    for (const v of [null, undefined, "", "/portal/dashboard", "/portal/login?destino=x", "/portal/trocar-senha", "//mal.exemplo/portal/x", "/portal//mal.exemplo", "https://mal.exemplo", "/clientes"]) {
      expect(loginComDestino(v), String(v)).toBe("/portal/login");
    }
  });
});
