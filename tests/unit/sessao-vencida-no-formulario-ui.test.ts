// @vitest-environment happy-dom
/**
 * SESSÃO QUE VENCE NO MEIO DE UM FORMULÁRIO: a entrada abre por cima da tela e o que foi digitado continua onde estava.
 * Antes, entrar de novo era sair da página, e a volta da conexão ou da aba também apagava o formulário.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement as h } from "react";
import { createRoot, type Root } from "react-dom/client";

const nav = vi.hoisted(() => ({ caminho: "/clientes/novo", push: [] as string[], refresh: 0 }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("sessao=encerrada&email=outro@x.exemplo"),
  usePathname: () => nav.caminho,
  useRouter: () => ({ push: (u: string) => nav.push.push(u), replace: () => {}, refresh: () => { nav.refresh++; } }),
}));
const auth = vi.hoisted(() => ({ resultado: { ok: true } as any, chamadas: [] as any[] }));
vi.mock("@/lib/acesso/entrar", () => ({ SemConexao: class extends Error {}, entrarComSenha: vi.fn(async (...a: any[]) => { auth.chamadas.push(a); return auth.resultado; }) }));
const avisos = vi.hoisted(() => [] as string[]);
vi.mock("@/components/ui/avisos", async (orig) => ({ ...(await orig<typeof import("@/components/ui/avisos")>()), toast: (t: string) => { avisos.push(t); } }));

import { EntrarDeNovo, MSG_SESSAO_NO_FORMULARIO, MSG_SESSAO_RETOMADA } from "@/components/acesso/entrar-de-novo";
import { FaixaConexao } from "@/components/pwa/faixa-conexao";
import { SincronizarAcesso, INTERVALO_FOCO_MS } from "@/components/acesso/sincronizar-acesso";
import { apiDoEscritorio, esquecerDigitado } from "@/lib/ui/algo-digitado";

let root: Root; let caixa: HTMLDivElement; let usuario: string | null; let statusApi: number;
const recarregar = vi.fn();
const flush = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 10)); }); };
const janela = () => document.querySelector("[data-entrar-de-novo]");
const campo = (n: string) => document.querySelector<HTMLInputElement>(`[name="${n}"]`)!;
async function digitar(el: HTMLInputElement, v: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
const salvar = async () => { const r = await fetch("/api/clientes", { method: "POST" }); await flush(); return r; };
const Tela = ({ comFormulario = true }) => h("main", null,
  comFormulario && h("form", null, h("input", { name: "nome" })), h("input", { type: "search", name: "busca" }),
  h(EntrarDeNovo, { email: "ana@canario.exemplo", usuarioId: "u1" }), h(FaixaConexao), h(SincronizarAcesso, { mudou: false }));
const montar = async (p = {}) => { await act(async () => { root.render(h(Tela, p)); }); await flush(); };

beforeEach(async () => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  usuario = null; statusApi = 401; nav.caminho = "/clientes/novo"; nav.push = []; nav.refresh = 0; auth.chamadas = []; auth.resultado = {};
  avisos.length = 0; recarregar.mockReset(); localStorage.setItem("frivo:sessao-renovada", String(Date.now()));
  vi.spyOn(window.location, "reload").mockImplementation(recarregar);
  window.fetch = vi.fn(async (u: any) => String(u).startsWith("/api/auth/session")
    ? new Response(JSON.stringify(usuario ? { user: { id: usuario } } : null), { status: 200 })
    : new Response(JSON.stringify({ erro: "x" }), { status: statusApi })) as any;
  globalThis.fetch = window.fetch;
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await montar();
});
afterEach(async () => { await act(async () => root.unmount()); caixa.remove(); esquecerDigitado(); vi.restoreAllMocks(); });

describe("salvar com a sessão vencida", () => {
  it("abre a entrada por cima, com o e-mail de quem estava usando; entrando, o formulário está como ficou", async () => {
    await digitar(campo("nome"), "Padaria do Bairro");
    expect((await salvar()).status).toBe(401); // a tela continua recebendo a resposta dela
    expect(janela()?.textContent).toContain(MSG_SESSAO_NO_FORMULARIO);
    expect(campo("email").value).toBe("ana@canario.exemplo");
    expect(campo("email").readOnly).toBe(true);
    expect(janela()?.textContent).not.toContain("encerrada"); // o endereço da tela de baixo não fala da entrada

    await digitar(campo("senha"), "Senha@123");
    usuario = "u1";
    await act(async () => { janela()!.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    await flush();
    expect(auth.chamadas[0][0]).toMatchObject({ email: "ana@canario.exemplo", senha: "Senha@123" });
    expect(janela()).toBeNull();
    expect(avisos).toEqual([MSG_SESSAO_RETOMADA]);
    expect(campo("nome").value).toBe("Padaria do Bairro");
    expect(nav.push).toEqual([]);
    expect(recarregar).not.toHaveBeenCalled();
  });

  it("outra pessoa logada no mesmo navegador não assume o que foi digitado", async () => {
    await digitar(campo("nome"), "Padaria"); await salvar();
    await digitar(campo("senha"), "Senha@123");
    usuario = "u2";
    await act(async () => { janela()!.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    await flush();
    expect(recarregar).toHaveBeenCalledOnce();
  });

  it("não abre sem nada digitado, com só uma busca, com a sessão valendo nem quando a gravação é recusada por outro motivo", async () => {
    await salvar(); expect(janela()).toBeNull();
    await digitar(campo("busca"), "padaria"); await salvar(); expect(janela()).toBeNull();
    await digitar(campo("nome"), "Padaria");
    usuario = "u1"; await salvar(); expect(janela()).toBeNull();
    usuario = null; statusApi = 403; await salvar(); expect(janela()).toBeNull();
  });

  it("o formulário que saiu da página (janela fechada, outra tela) não conta", async () => {
    await digitar(campo("nome"), "Padaria"); await montar({ comFormulario: false });
    await salvar(); expect(janela()).toBeNull();
    await montar(); await digitar(campo("nome"), "Padaria");
    nav.caminho = "/clientes"; await montar();
    await salvar(); expect(janela()).toBeNull();
  });
});

describe("a página que se recarrega sozinha", () => {
  it("volta da conexão: relê os dados sem recarregar a página, e o digitado fica", async () => {
    await digitar(campo("nome"), "Padaria");
    await act(async () => { window.dispatchEvent(new Event("offline")); });
    await act(async () => { window.dispatchEvent(new Event("online")); }); await flush();
    expect([recarregar.mock.calls.length, nav.refresh, campo("nome").value]).toEqual([0, 1, "Padaria"]);
  });

  it("volta para a aba com a sessão vencida: com algo digitado abre a entrada; sem, segue para o login", async () => {
    const agora = Date.now(); const relogio = vi.spyOn(Date, "now");
    const voltar = async (n: number) => { relogio.mockReturnValue(agora + n * (INTERVALO_FOCO_MS + 60_000)); await act(async () => { document.dispatchEvent(new Event("visibilitychange")); }); await flush(); };
    await voltar(1); expect(nav.refresh).toBe(1); expect(janela()).toBeNull();
    await digitar(campo("nome"), "Padaria");
    await voltar(2); expect(nav.refresh).toBe(1); expect(janela()).not.toBeNull();
  });
});

it("só as APIs do escritório: a entrada, o portal, os links públicos e o app têm o aviso deles", () => {
  const o = "https://frivo.exemplo";
  expect(["/api/clientes", `${o}/api/orcamentos/x`].every((u) => apiDoEscritorio(u, o))).toBe(true);
  expect(["/api/auth/session", "/api/portal/os", "/api/publico/x", "/api/tecnico/sync", "/clientes", "https://outro.exemplo/api/clientes"].some((u) => apiDoEscritorio(u, o))).toBe(false);
});
