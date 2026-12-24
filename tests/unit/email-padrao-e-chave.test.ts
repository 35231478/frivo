// @vitest-environment happy-dom
/**
 * E-mail de Configurações (22/12): o modelo editado volta ao texto de fábrica e a chave do Resend pode ser removida.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactNode } from "react";
import { htmlParaTexto } from "@/lib/email-texto";
import { TEMPLATES_PADRAO } from "@/lib/email-templates";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace, refresh: nav.refresh, back: () => {} }),
  usePathname: () => "/configuracoes", useSearchParams: () => new URLSearchParams(),
  redirect: () => { throw new Error("redirect"); },
}));
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: ({ href, children, scroll: _s, prefetch: _p, ...resto }: any) => React.createElement("a", { href, ...resto }, children) };
});
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async (..._a: unknown[]) => true) }));
vi.mock("@/components/ui/avisos", async (o) => {
  return { ...(await o<object>()), toast: (...a: unknown[]) => avisos.toast(...a), confirmar: (...a: unknown[]) => avisos.confirmar(...a) };
});
let root: Root | undefined; let caixa: HTMLDivElement | undefined;
beforeEach(() => {
  nav.push.mockClear(); nav.replace.mockClear();
  avisos.toast.mockClear(); avisos.confirmar.mockReset(); avisos.confirmar.mockResolvedValue(true);
});
afterEach(async () => {
  await act(async () => root?.unmount()); root = undefined; caixa?.remove(); document.body.innerHTML = ""; document.body.style.overflow = "";
  vi.unstubAllGlobals();
});

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
async function montar(el: ReactNode) {
  caixa = document.createElement("div"); document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root!.render(el as any); });
  await esperar();
}
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const respostaJson = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });
async function comPermissoes(filho: ReactNode, permissoes: Permissoes = permissoesTotais()) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  return createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: filho });
}

const chamadas: { url: string; metodo: string; corpo: any }[] = [];
function servidor(rotas: Record<string, () => Response>) {
  chamadas.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const metodo = init?.method ?? "GET";
    chamadas.push({ url, metodo, corpo: init?.body ? JSON.parse(String(init.body)) : null });
    return rotas[`${metodo} ${url}`]?.() ?? respostaJson({ erro: "rota não prevista" }, 500);
  }));
}
const PADRAO = TEMPLATES_PADRAO[0];

describe("modelo de e-mail: Voltar ao padrão", () => {
  const abrir = async (modelo: object, permissoes?: Permissoes) => {
    const { EmailTemplatesClient } = await import("@/components/config/email-templates-client");
    servidor({
      "GET /api/email/templates": () => respostaJson([{ id: "m1", tipo: PADRAO.tipo, nome: PADRAO.nome, assunto: "Assunto trocado", corpo: "<p>Estragado</p>", ativo: false, ...modelo }]),
      "PUT /api/email/templates/m1": () => respostaJson({ id: "m1", tipo: PADRAO.tipo, nome: PADRAO.nome, ...chamadas.at(-1)!.corpo }),
    });
    await montar(await comPermissoes(createElement(EmailTemplatesClient), permissoes));
    await clicar($("[data-modelo-email='m1']"));
  };
  it("preenche assunto e corpo de fábrica sem gravar; o Salvar grava, e ativo ou inativo fica como estava", async () => {
    await abrir({});
    await clicar($("[data-voltar-ao-padrao]"));
    expect($<HTMLTextAreaElement>("textarea")!.value).toBe(htmlParaTexto(PADRAO.corpo).texto); // texto comum na tela (#1460); o gravado é o de fábrica
    expect(chamadas.filter((c) => c.metodo !== "GET")).toEqual([]);
    expect($<HTMLButtonElement>("[data-voltar-ao-padrao]")!.disabled).toBe(true);
    await clicar($("[data-salvar-modelo-email]"));
    expect(chamadas.at(-1)).toEqual({ url: "/api/email/templates/m1", metodo: "PUT", corpo: { assunto: PADRAO.assunto, corpo: PADRAO.corpo, ativo: false, remetenteEmail: null } });
  });
  it("já no padrão, o botão fica desligado; modelo sem texto de fábrica e quem só vê não têm o botão", async () => {
    await abrir({ assunto: PADRAO.assunto, corpo: PADRAO.corpo });
    expect($<HTMLButtonElement>("[data-voltar-ao-padrao]")!.disabled).toBe(true);
    await act(async () => root?.unmount()); caixa?.remove();
    await abrir({ tipo: "TIPO_ANTIGO" });
    expect($("[data-voltar-ao-padrao]")).toBeNull();
    await act(async () => root?.unmount()); caixa?.remove();
    await abrir({}, montarPermissoes({ configuracoes: ["visualizar"] }));
    expect($("[data-voltar-ao-padrao]")).toBeNull();
  });
});

describe("chave do Resend: Remover", () => {
  const abrir = async (temApiKey: boolean, excluir = () => respostaJson({ ok: true })) => {
    const { EmailConfigClient } = await import("@/components/config/email-config-client");
    servidor({ "GET /api/email/config": () => respostaJson({ ativo: true, remetente: "contato@polar.exemplo", temApiKey }), "DELETE /api/email/config": excluir });
    await montar(await comPermissoes(createElement(EmailConfigClient)));
  };
  it("sem chave guardada, sem botão; com chave, pergunta antes e cancelar não chama nada", async () => {
    await abrir(false);
    expect($("[data-remover-chave-email]")).toBeNull();
    await act(async () => root?.unmount()); caixa?.remove();
    await abrir(true);
    avisos.confirmar.mockResolvedValueOnce(false);
    await clicar($("[data-remover-chave-email]"));
    expect(avisos.confirmar.mock.calls[0][0]).toMatchObject({ perigo: true, confirmarTexto: "Remover chave" });
    expect(chamadas.some((c) => c.metodo === "DELETE")).toBe(false);
  });
  it("confirmado, remove só a chave: o botão some e o remetente digitado fica", async () => {
    await abrir(true);
    await clicar($("[data-remover-chave-email]"));
    expect(chamadas.at(-1)).toMatchObject({ url: "/api/email/config", metodo: "DELETE" });
    expect($("[data-remover-chave-email]")).toBeNull();
    expect([...document.querySelectorAll("input")].some((i) => i.value === "contato@polar.exemplo")).toBe(true);
    expect(avisos.toast).toHaveBeenCalledWith("Chave do Resend removida.");
  });
  it("o servidor recusou: a mensagem aparece e a chave continua", async () => {
    await abrir(true, () => respostaJson({ erro: "Sem permissão para esta ação. Fale com o administrador." }, 403));
    await clicar($("[data-remover-chave-email]"));
    expect($("[data-erro-email]")!.textContent).toBeTruthy();
    expect($("[data-remover-chave-email]")).toBeTruthy();
  });
});

describe("DELETE /api/email/config", () => {
  it("apaga só a chave, só da empresa de quem pediu, e exige Configurações › gerenciar", async () => {
    vi.resetModules();
    const updateMany = vi.fn(async () => ({ count: 1 })); let libera = true;
    vi.doMock("@/lib/prisma", () => ({ prisma: { emailConfig: { updateMany } } }));
    vi.doMock("@/lib/email", () => ({ enviarEmailTeste: vi.fn() }));
    const exigirPermissao = vi.fn(async () => (libera ? { session: { user: { empresaId: "e1" } } } : { erro: true, resposta: respostaJson({ erro: "x" }, 403) }));
    vi.doMock("@/lib/permissoes-server", () => ({ exigirPermissao }));
    const { DELETE } = await import("@/app/api/email/config/route");
    expect((await DELETE()).status).toBe(200);
    expect(exigirPermissao).toHaveBeenCalledWith("configuracoes", "gerenciar");
    expect(updateMany).toHaveBeenCalledWith({ where: { empresaId: "e1" }, data: { apiKey: null } });
    libera = false;
    expect((await DELETE()).status).toBe(403);
    expect(updateMany).toHaveBeenCalledTimes(1);
  });
});
