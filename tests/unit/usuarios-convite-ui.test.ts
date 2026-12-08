// @vitest-environment happy-dom
/**
 * Configurações › Usuários usa o MESMO convite do Acesso ao app (um jeito só de convidar):
 *  - o modal "Acesso de …" carrega a situação de /api/usuarios/[id]/acesso e mostra o componente único;
 *  - lá não há "Avançado › senha manual" (usuário do escritório nunca recebe senha de outra pessoa) nem "Bloquear"
 *    (bloquear é o Inativar da lista, com as travas de lá);
 *  - logo depois de criar, o modal abre com o link recém-gerado na memória (copiar sem gerar outro);
 *  - e no código: as telas usam o componente único; o aviso antigo de convite e a rota /convite não existem mais.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("@/components/ui/avisos", async (orig) => ({ ...(await orig<typeof import("@/components/ui/avisos")>()), toast: () => {}, confirmar: async () => true }));

let root: Root; let caixa: HTMLDivElement;
const flush = async () => { for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const $ = (sel: string) => document.body.querySelector(sel) as HTMLElement | null;
async function clicar(el: Element | null) { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await flush(); }

const LINK = "http://localhost:3000/definir-senha?token=AYUsQbmCkmK3xzGwWFlfMrmpyLwKY3LETWe419vRiv0";
let chamadas: { url: string; metodo: string }[] = [];
beforeEach(() => {
  chamadas = [];
  globalThis.fetch = vi.fn(async (url: any, init: any) => {
    chamadas.push({ url: String(url), metodo: init?.method ?? "GET" });
    return new Response(JSON.stringify({
      email: "nina@ficticio.test", temLogin: true, acessoAtivo: true, role: "OPERADOR", situacao: "CONVITE_ENVIADO", podeConvidar: true,
      convite: { enviadoEm: "2026-12-03T15:00:00.000Z", enviadoPor: "Ana Fictícia", expiraEm: "2026-12-06T15:00:00.000Z", emailEnviado: true },
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as any;
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn(async () => {}) } });
});
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); });

async function montar(props: any) {
  const { ModalAcessoUsuario } = await import("@/components/cadastros/editores/editor-usuario");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(ModalAcessoUsuario, { onFechar: () => {}, ...props })); });
  await flush();
}

describe("Usuários: o mesmo componente de convite", () => {
  it("o modal busca a situação e mostra o convite — sem Avançado e sem Bloquear", async () => {
    await montar({ usuario: { id: "u9", nome: "Nina Fictícia", email: "nina@ficticio.test", telefone: null } });
    expect(chamadas[0]).toEqual({ url: "/api/usuarios/u9/acesso", metodo: "GET" });
    expect($("[data-acesso-convite]")).toBeTruthy();
    expect($("[data-acesso-situacao]")?.textContent).toBe("Convite enviado");
    expect($("[data-acesso-detalhe]")?.textContent).toMatch(/por Ana Fictícia/);
    expect($("[data-acesso-avancado]")).toBeNull();
    expect($("[data-acesso-bloquear]")).toBeNull();
    for (const a of ["convidar", "copiar", "whatsapp", "cancelar"]) expect($(`[data-acesso-${a}]`), a).toBeTruthy();
  });

  it("logo depois de criar: abre com o link na memória (copiar não gera outro)", async () => {
    const inicial = { email: "nina@ficticio.test", temLogin: true, acessoAtivo: true, role: "OPERADOR", situacao: "CONVITE_ENVIADO", podeConvidar: true,
      convite: { enviadoEm: "2026-12-03T15:00:00.000Z", enviadoPor: "Ana Fictícia", expiraEm: "2026-12-06T15:00:00.000Z", emailEnviado: true } };
    await montar({ usuario: { id: "u9", nome: "Nina Fictícia", email: "nina@ficticio.test" }, inicial, linkInicial: { link: LINK, expiraEm: inicial.convite.expiraEm, emailEnviado: true } });
    expect(chamadas).toEqual([]);
    expect(($("[data-acesso-link]") as HTMLInputElement).value).toBe(LINK);
    await clicar($("[data-acesso-copiar]"));
    expect(chamadas).toEqual([]);
    expect((navigator.clipboard.writeText as any).mock.calls[0][0]).toBe(LINK);
  });

  it("QA-03: o e-mail não saiu (empresa sem e-mail): diz \"Convite criado\" e \"E-mail não enviado\", e copiar o link vem primeiro", async () => {
    const inicial = { email: "nina@ficticio.test", temLogin: true, acessoAtivo: true, role: "OPERADOR", situacao: "CONVITE_ENVIADO", podeConvidar: true,
      convite: { enviadoEm: "2026-12-03T15:00:00.000Z", enviadoPor: "Ana Fictícia", expiraEm: "2026-12-06T15:00:00.000Z", emailEnviado: false } };
    await montar({ usuario: { id: "u9", nome: "Nina Fictícia", email: "nina@ficticio.test" }, inicial,
      linkInicial: { link: LINK, expiraEm: inicial.convite.expiraEm, emailEnviado: false, erroEmail: "E-mail não configurado ou inativo" } });
    expect($("[data-acesso-situacao]")?.textContent).toBe("Convite criado");
    expect($("[data-acesso-email-falhou]")?.textContent).toBe("E-mail não enviado");
    const acoes = [...document.body.querySelectorAll("[data-acesso-convite] button")].map((b) =>
      ["copiar", "whatsapp", "convidar", "cancelar"].find((a) => b.hasAttribute(`data-acesso-${a}`))).filter(Boolean);
    expect(acoes).toEqual(["copiar", "whatsapp", "convidar", "cancelar"]);
  });

  it("convite valendo, mas só o link (sem e-mail): o rótulo também é \"Convite criado\"", async () => {
    const { rotuloDaSituacao } = await import("@/lib/acesso/convite-estado");
    expect(rotuloDaSituacao({ situacao: "CONVITE_ENVIADO", convite: { emailEnviado: false } })).toBe("Convite criado");
    expect(rotuloDaSituacao({ situacao: "CONVITE_ENVIADO", convite: { emailEnviado: true } })).toBe("Convite enviado");
    expect(rotuloDaSituacao({ situacao: "CONVITE_EXPIRADO", convite: { emailEnviado: false } })).toBe("Convite expirado");
  });
});

describe("um jeito só de convidar (código)", () => {
  const RAIZ = path.resolve(__dirname, "../..");
  const fonte = (f: string) => readFileSync(path.join(RAIZ, f), "utf8");
  it("colaborador e usuários usam o componente único; o aviso antigo e a rota /convite saíram", () => {
    expect(fonte("components/forms/acesso-app-colaborador.tsx")).toContain("<AcessoPorConvite");
    expect(fonte("components/cadastros/editores/editor-usuario.tsx")).toContain("<AcessoPorConvite");
    expect(fonte("components/cadastros/editores/editor-usuario.tsx")).not.toContain("AvisoConvite");
    expect(existsSync(path.join(RAIZ, "app/api/usuarios/[id]/convite/route.ts"))).toBe(false);
    expect(fonte("lib/usuarios/convite.ts")).not.toMatch(/export (async )?function enviarConvite|gerarTokenConvite/);
  });
});
