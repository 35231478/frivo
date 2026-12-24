// @vitest-environment happy-dom
/**
 * Convite e "Esqueci minha senha": o link que não pôde ser conferido (sem conexão, servidor fora) dá para tentar de
 * novo ali mesmo; o recusado leva ao login, e o de nova senha também ao pedido de um link novo.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { DefinirSenhaForm } from "@/components/auth/definir-senha-form";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {} }), useSearchParams: () => new URLSearchParams("token=abc") }));
vi.mock("next-auth/react", () => ({ signIn: vi.fn() }));

let root: Root; let caixa: HTMLDivElement;
const resposta = (status: number, corpo: unknown) => ({ ok: status < 400, status, json: async () => corpo });
const abrir = async (f: ReturnType<typeof vi.fn>) => {
  vi.stubGlobal("fetch", f);
  await act(async () => { root.render(createElement(DefinirSenhaForm)); });
};
const texto = () => caixa.textContent ?? "";
const links = () => [...caixa.querySelectorAll("a")].map((a) => `${a.textContent}|${a.getAttribute("href")}`);
const botao = (t: string) => [...caixa.querySelectorAll("button")].find((b) => b.textContent?.includes(t));

describe("definir senha pelo link", () => {
  beforeEach(() => { (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true; caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa); });
  afterEach(async () => { await act(async () => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

  it.each([
    ["sem conexão", () => Promise.reject(new Error("rede")), "Sem conexão. Tente de novo."],
    ["servidor fora", async () => resposta(503, {}), "Não foi possível conferir o link. Tente de novo."],
  ])("%s: Tentar de novo confere outra vez e abre o formulário", async (_n, falha, msg) => {
    const f = vi.fn().mockImplementationOnce(falha).mockResolvedValue(resposta(200, { nome: "Rita Lopes", email: "rita@x.test", finalidade: "convite" }));
    await abrir(f);
    expect(texto()).toContain(msg);
    await act(async () => { botao("Tentar de novo")!.click(); });
    expect(f).toHaveBeenCalledTimes(2);
    expect(texto()).toContain("rita@x.test");
    expect(caixa.querySelectorAll("input")).toHaveLength(2);
  });
  it("convite recusado: leva ao login, sem oferecer tentar de novo", async () => {
    await abrir(vi.fn(async () => resposta(400, { erro: "Este convite já foi usado.", finalidade: "convite" })));
    expect(links()).toEqual(["Voltar para o login|/login"]);
    expect(botao("Tentar de novo")).toBeUndefined();
  });
  it("nova senha recusada: pedir um novo link ou voltar para o login", async () => {
    await abrir(vi.fn(async () => resposta(400, { erro: "Link vencido.", finalidade: "recuperacao" })));
    expect(links()).toEqual(["Pedir um novo link|/esqueci-senha", "Voltar para o login|/login"]);
  });
});
