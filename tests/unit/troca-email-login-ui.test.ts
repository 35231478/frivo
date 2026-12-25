// @vitest-environment happy-dom
/**
 * Configurações › Usuários › Editar: o e-mail de login pode mudar. O novo fica "a confirmar", com Reenviar link e Cancelar
 * troca; recusado, o motivo fica no campo e nada mais é salvo; o próprio, o do app e o do dono são trocados em outro lugar.
 * E a página pública: abrir o link só mostra; quem troca é o botão.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const avisos = vi.hoisted(() => ({ lista: [] as string[] }));
vi.mock("@/components/ui/avisos", async (orig) => ({ ...(await orig<typeof import("@/components/ui/avisos")>()), toast: (t: string) => { avisos.lista.push(t); }, confirmar: async () => true }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<typeof import("next/navigation")>()), useSearchParams: () => new URLSearchParams("token=tok"), useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

let root: Root; let caixa: HTMLDivElement;
let chamadas: { url: string; metodo: string; corpo: any }[] = [];
let responder: (url: string, metodo: string, corpo: any) => { status?: number; json: any };
const flush = async () => { for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const $ = (sel: string) => document.body.querySelector(sel) as HTMLElement | null;
const botao = (texto: string) => [...document.body.querySelectorAll("button")].find((b) => b.textContent?.trim() === texto) ?? null;
async function clicar(el: Element | null) { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await flush(); }
async function digitar(el: HTMLInputElement, v: string) {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); });
}
const campoEmail = () => $('input[type="email"]') as HTMLInputElement;
const gravou = () => chamadas.filter((c) => c.metodo !== "GET").map((c) => `${c.metodo} ${c.url.split("?")[0]}`);

beforeEach(() => {
  chamadas = []; avisos.lista = [];
  responder = (url) => ({ json: url.includes("/cadastros/perfis-acesso") ? { itens: [], total: 0 } : { id: "u9" } });
  globalThis.fetch = vi.fn(async (url: any, init: any) => {
    const metodo = init?.method ?? "GET", corpo = init?.body ? JSON.parse(init.body) : null;
    chamadas.push({ url: String(url), metodo, corpo });
    const r = responder(String(url), metodo, corpo);
    return new Response(JSON.stringify(r.json), { status: r.status ?? 200, headers: { "Content-Type": "application/json" } });
  }) as any;
});
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); });

async function desenhar(el: any) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(el); }); await flush();
}
const NINA = { id: "u9", nome: "Nina Fictícia", email: "nina@ficticio.test", role: "OPERADOR", ativo: true, perfilAcessoId: null };
async function editar(item: any, eu = "u1", tecnicos: string[] = []) {
  const { criarEditorUsuario } = await import("@/components/cadastros/editores/editor-usuario");
  const salvo = vi.fn(), fechou = vi.fn();
  await desenhar(createElement(criarEditorUsuario(eu, tecnicos), { item, aberto: true, onFechar: fechou, onSalvo: salvo } as any));
  return { salvo, fechou };
}
const PENDENTE = { email: "nova@ficticio.test", expiraEm: "2026-12-28T15:00:00.000Z" };

describe("Editar usuário: e-mail de login", () => {
  it("salvar pede a troca primeiro, avisa para onde foi o link e salva o resto", async () => {
    responder = (url) => ({ json: url.endsWith("/u9/email") ? { pendente: PENDENTE } : { id: "u9", itens: [] } });
    const { salvo } = await editar(NINA);
    expect(campoEmail().disabled).toBe(false);
    await digitar(campoEmail(), "Nova@ficticio.test");
    await clicar(botao("Salvar"));
    expect(gravou()[0]).toBe("POST /api/usuarios/u9/email");
    expect(chamadas.find((c) => c.url.endsWith("/email"))!.corpo).toEqual({ email: "nova@ficticio.test" });
    // O cadastro nunca leva o e-mail: a rota dele recusa o campo
    expect(chamadas.filter((c) => c.metodo !== "GET" && c.url.includes("/cadastros/")).every((c) => !("email" in (c.corpo ?? {})))).toBe(true);
    expect(avisos.lista).toEqual(["Link de confirmação enviado para nova@ficticio.test."]);
    expect(salvo).toHaveBeenCalledTimes(1);
  });

  it("sem mexer no e-mail, nenhum pedido sai", async () => {
    await editar(NINA);
    await clicar(botao("Salvar"));
    expect(gravou().some((g) => g.endsWith("/email"))).toBe(false);
  });

  it("recusado: o motivo fica no campo e o cadastro não é salvo", async () => {
    responder = (url) => url.endsWith("/email") ? { status: 409, json: { erro: "Este e-mail já é login de outro usuário do Frivo. Use outro e-mail.", campos: { email: "Este e-mail já é login de outro usuário do Frivo. Use outro e-mail." } } } : { json: { itens: [] } };
    const { salvo } = await editar(NINA);
    await digitar(campoEmail(), "outro@ficticio.test");
    await clicar(botao("Salvar"));
    expect(document.body.textContent).toContain("já é login de outro usuário");
    expect(campoEmail().getAttribute("aria-invalid")).toBe("true");
    expect(gravou()).toEqual(["POST /api/usuarios/u9/email"]);
    expect(salvo).not.toHaveBeenCalled();
  });

  it("a confirmar: mostra o novo e-mail; reenviar e cancelar funcionam, e fechar relê a lista", async () => {
    responder = (url, metodo) => ({ json: url.endsWith("/email") ? { pendente: metodo === "DELETE" ? null : PENDENTE } : { itens: [] } });
    const { salvo, fechou } = await editar({ ...NINA, trocaEmail: PENDENTE });
    expect($("[data-email-a-confirmar]")?.textContent).toContain("nova@ficticio.test");
    expect(campoEmail().value).toBe("nina@ficticio.test");
    await clicar($("[data-reenviar-troca]"));
    await clicar($("[data-cancelar-troca]"));
    expect(gravou()).toEqual(["POST /api/usuarios/u9/email", "DELETE /api/usuarios/u9/email"]);
    expect($("[data-email-a-confirmar]")).toBeNull();
    await clicar(botao("Cancelar"));
    expect(salvo).toHaveBeenCalledTimes(1); expect(fechou).not.toHaveBeenCalled();
  });

  it("o próprio, o login do app com ficha e o dono: campo fechado, com onde trocar", async () => {
    for (const [item, eu, tecnicos, onde] of [
      [NINA, "u9", [], "Meu perfil"], [{ ...NINA, role: "TECNICO" }, "u1", ["nina@ficticio.test"], "ficha do colaborador"], [{ ...NINA, role: "SUPER_ADMIN" }, "u1", [], "Meu perfil"],
    ] as const) {
      await editar(item, eu, [...tecnicos]);
      expect(campoEmail().disabled).toBe(true);
      expect(document.body.textContent).toContain(onde);
      await act(async () => root.unmount()); caixa.remove();
    }
    await editar({ ...NINA, role: "TECNICO" });
    expect(campoEmail().disabled).toBe(false);
  });
});

describe("/confirmar-email", () => {
  const pagina = async () => desenhar(createElement((await import("@/components/auth/confirmar-email-form")).ConfirmarEmailForm));
  it("abrir só mostra; o botão confirma", async () => {
    responder = (_u, metodo) => ({ json: metodo === "POST" ? { ok: true, email: "nova@ficticio.test" } : { nome: "Nina Fictícia", email: "nova@ficticio.test", empresa: "Clima A" } });
    await pagina();
    expect($("[data-email-novo]")?.textContent).toBe("nova@ficticio.test");
    expect(gravou()).toEqual([]);
    await clicar(botao("Confirmar e-mail"));
    expect(gravou()).toEqual(["POST /api/publico/confirmar-email"]);
    expect(document.body.textContent).toContain("E-mail confirmado");
  });
  it("link recusado: o motivo e o caminho para o login; servidor fora: tentar de novo", async () => {
    responder = () => ({ status: 400, json: { erro: "Este link expirou (vale 72 horas). Peça a troca de novo ao administrador." } });
    await pagina();
    expect($('[role="alert"]')?.textContent).toContain("expirou");
    expect($('a[href="/login"]')).toBeTruthy(); expect(botao("Confirmar e-mail")).toBeNull();
    await act(async () => root.unmount()); caixa.remove();
    responder = () => ({ status: 500, json: {} });
    await pagina();
    responder = () => ({ json: { nome: "Nina Fictícia", email: "nova@ficticio.test", empresa: "Clima A" } });
    await clicar(botao("Tentar de novo"));
    expect($("[data-email-novo]")).toBeTruthy();
  });
});
