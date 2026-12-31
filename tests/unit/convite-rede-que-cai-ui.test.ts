// @vitest-environment happy-dom
/**
 * O primeiro dia na rua, 3G que cai: a senha do convite chega ao servidor e a resposta se perde; falta sinal só na hora
 * de entrar; o login sem sinal. Nada disso pode deixar a pessoa sem saber se a senha vale, nem tirar da tela.
 * A conversa com o servidor é a de verdade (lib/acesso/entrar), com um servidor de mentira no lugar da rede.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { DefinirSenhaForm, MSG_SENHA_SALVA_SEM_CONEXAO } from "@/components/auth/definir-senha-form";
import { LoginForm } from "@/components/auth/login-form";
import { SemConexao, entrarComSenha } from "@/lib/acesso/entrar";

const nav = vi.hoisted(() => ({ foi: [] as string[] }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: (u: string) => nav.foi.push(u), refresh() {} }), useSearchParams: () => new URLSearchParams("token=abc") }));

const SENHA = "Nova-senha9";
const cai = () => Promise.reject(new TypeError("Failed to fetch"));
const r = (status: number, corpo: unknown) => Promise.resolve({ ok: status < 400, status, json: async () => corpo });
/** O servidor: guarda a senha do convite uma vez só, e entra com ela */
let servidor: { senha: string | null; gravacoes: number; entradas: number; perderResposta: boolean; semLogin: boolean };
const rede = vi.fn((url: string, init?: RequestInit): Promise<any> => {
  if (url.includes("/api/publico/definir-senha")) {
    if (init?.method !== "POST") return r(200, { nome: "Nilo Prado", email: "nilo@x.test", finalidade: "convite" });
    if (servidor.senha) return r(400, { erro: "Este link já foi usado." });
    servidor.senha = JSON.parse(String(init.body)).senha; servidor.gravacoes++;
    return servidor.perderResposta ? cai() : r(200, { ok: true, email: "nilo@x.test" });
  }
  if (servidor.semLogin) return cai();
  if (url.endsWith("/csrf")) return r(200, { csrfToken: "t" });
  const dados = new URLSearchParams(String(init?.body));
  const certo = dados.get("senha") === servidor.senha && dados.get("email") === "nilo@x.test";
  if (certo) servidor.entradas++;
  return r(certo ? 200 : 401, { url: `http://localhost/login${certo ? "" : "?error=CredentialsSignin&code=bloqueado-7"}` });
});

let root: Root; let caixa: HTMLDivElement;
const esperar = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((ok) => setTimeout(ok, 0)); }); };
const digitar = async (i: number, v: string) => act(async () => {
  const el = caixa.querySelectorAll("input")[i];
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true }));
});
const enviar = async () => { await act(async () => { caixa.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); }); await esperar(); };
const abrir = async (Tela: React.ComponentType) => { await act(async () => { root.render(createElement(Tela)); }); await esperar(); };

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true; vi.stubGlobal("fetch", rede); rede.mockClear();
  nav.foi = []; servidor = { senha: null, gravacoes: 0, entradas: 0, perderResposta: false, semLogin: false };
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
});
afterEach(async () => { await act(async () => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

describe("convite com a rede caindo", () => {
  const preencher = async () => { await abrir(DefinirSenhaForm); await digitar(0, SENHA); await digitar(1, SENHA); await enviar(); };

  it("a senha foi gravada e a resposta se perdeu: tocar de novo entra, sem 'link já foi usado'", async () => {
    servidor.perderResposta = true;
    await preencher();
    expect(caixa.textContent).toContain("Sem conexão. Tente de novo.");
    expect(servidor.gravacoes).toBe(1);
    await enviar();
    expect(caixa.textContent).not.toContain("já foi usado");
    expect([servidor.gravacoes, servidor.entradas, nav.foi]).toEqual([1, 1, ["/inicio"]]);
  });
  it("com outra senha digitada depois, a recusa do link aparece (a que vale é a primeira)", async () => {
    servidor.perderResposta = true;
    await preencher();
    await digitar(0, "Outra-senha9"); await digitar(1, "Outra-senha9"); await enviar();
    expect(caixa.textContent).toContain("já foi usado");
    expect(nav.foi).toEqual([]);
  });
  it("a senha foi gravada e faltou sinal só para entrar: diz que está salva, e o botão só entra", async () => {
    servidor.semLogin = true;
    await preencher();
    expect(caixa.textContent).toContain(MSG_SENHA_SALVA_SEM_CONEXAO);
    expect(caixa.querySelector("button[type=submit]")!.textContent).toContain("Entrar");
    servidor.semLogin = false;
    await enviar();
    expect([servidor.gravacoes, servidor.entradas, nav.foi]).toEqual([1, 1, ["/inicio"]]);
  });
  it("entrou: o botão segue ocupado enquanto o app abre", async () => {
    await preencher();
    expect(nav.foi).toEqual(["/inicio"]);
    expect(caixa.querySelector<HTMLButtonElement>("button[type=submit]")!.disabled).toBe(true);
  });
});

describe("login com a rede caindo", () => {
  it("fica na tela, com o e-mail e a senha digitados; com sinal, entra", async () => {
    servidor.senha = SENHA; servidor.semLogin = true;
    await abrir(LoginForm); await digitar(0, "nilo@x.test"); await digitar(1, SENHA); await enviar();
    expect(caixa.textContent).toContain("Sem conexão. Tente de novo.");
    expect([...caixa.querySelectorAll("input")].slice(0, 2).map((i) => i.value)).toEqual(["nilo@x.test", SENHA]);
    servidor.semLogin = false;
    await enviar();
    expect(nav.foi).toEqual(["/inicio"]);
    expect(caixa.querySelector<HTMLButtonElement>("button[type=submit]")!.disabled).toBe(true);
  });
  it("a recusa do servidor chega com o motivo; a queda vira SemConexao", async () => {
    servidor.senha = SENHA;
    expect(await entrarComSenha({ email: "nilo@x.test", senha: "errada", lembrar: "false" })).toEqual({ error: "CredentialsSignin", code: "bloqueado-7" });
    servidor.semLogin = true;
    await expect(entrarComSenha({ email: "nilo@x.test", senha: SENHA, lembrar: "false" })).rejects.toBeInstanceOf(SemConexao);
  });
});
