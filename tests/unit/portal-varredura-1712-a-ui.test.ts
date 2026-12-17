// @vitest-environment happy-dom
/**
 * VARREDURA DO PORTAL 17/12, grupo A (docs/varredura/portal-cliente-17-12.md):
 *  - PC2-01: dentro do portal, o 404 e o erro inesperado ficam no menu e na marca da empresa, e a saída é o Início do
 *    portal (antes: a tela do Frivo, e "Ir para o início" levava ao site do Frivo). O endereço do portal que não existe
 *    cai nesse 404;
 *  - PC2-02: no computador, o meio do cartão "Urgente" é o (i) da definição; clicar ali não escolhia a urgência.
 *    Agora qualquer ponto do cartão escolhe, e o (i) continua abrindo a definição.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/portal/chamados/novo", useSearchParams: () => new URLSearchParams(),
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
}));

let root: Root | undefined; let caixa: HTMLDivElement;
const esperar = async (n = 4) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
const $ = (sel: string) => caixa.querySelector(sel) as HTMLElement | null;
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; caixa?.remove(); vi.restoreAllMocks(); });
async function montar(el: any) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(el); });
  await esperar();
}
const saida = (html: string) => {
  const d = new DOMParser().parseFromString(html, "text/html");
  return [...d.querySelectorAll("a")].map((a) => [a.textContent?.trim(), a.getAttribute("href")]);
};

describe("PC2-01: 404 e erro dentro do portal", () => {
  it("404: mensagem que não diz se o registro existe, sem a marca do Frivo, e a saída é o Início do portal", async () => {
    const { default: P } = await import("@/app/(portal)/portal/(protegido)/not-found");
    const html = renderToStaticMarkup(createElement(P));
    expect(html).toContain("Página não encontrada");
    expect(html).toContain("O endereço não existe ou não está disponível para o seu acesso.");
    expect(saida(html)).toEqual([["Ir para o início", "/portal/dashboard"]]);
    expect(html, "a tela de dentro do portal não leva ao site do Frivo").not.toMatch(/href="\/"/);
    expect(html).not.toMatch(/frivo/i);
  });

  it("erro inesperado: \"Tentar de novo\" e \"Ir para o início\" do portal; nada técnico na tela", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { default: E } = await import("@/app/(portal)/portal/(protegido)/error");
    const erro = Object.assign(new Error("PrismaClientKnownRequestError P2025"), { digest: "123" });
    await montar(createElement(E, { error: erro, reset: vi.fn() }));
    expect($("[data-acao-erro='portal']")!.getAttribute("href")).toBe("/portal/dashboard");
    expect($("[data-acao-erro='tentar']")).toBeTruthy();
    expect(caixa.textContent).not.toMatch(/Prisma|P2025/);
  });

  it("endereço do portal que não existe: cai no 404 do portal", async () => {
    const { default: P } = await import("@/app/(portal)/portal/(protegido)/[...naoExiste]/page");
    expect(() => P()).toThrow("NEXT_NOT_FOUND");
  });
});

describe("PC2-02: a urgência pelo cartão inteiro", () => {
  async function formulario() {
    const { ChamadoForm } = await import("@/components/portal/chamado-form");
    await montar(createElement(ChamadoForm, {
      unidades: [{ id: "u1", nome: "Sede" }], equipamentos: [], tiposProblema: [],
      motivos: [{ id: "m1", nome: "Equipamento parado", nivel: "URGENTE" as const }],
    }));
  }
  const marcada = () => [...caixa.querySelectorAll("[data-urgencia-opcao] input")].find((i) => (i as HTMLInputElement).checked)?.getAttribute("value");

  it("clicar no (i) do meio do cartão escolhe a urgência e abre a definição", async () => {
    await formulario();
    expect(marcada()).toBe("NORMAL");
    const dica = $("[data-urgencia-opcao='URGENTE'] [data-dica]")!;
    await act(async () => { dica.click(); });
    await esperar();
    expect(marcada()).toBe("URGENTE");
    expect(dica.getAttribute("aria-expanded")).toBe("true");
    expect($("[data-motivos-urgencia]"), "Urgente mostra os motivos").toBeTruthy();
  });

  it("clicar de novo na opção já escolhida não apaga o motivo marcado", async () => {
    await formulario();
    await act(async () => { ($("[data-urgencia-opcao='URGENTE'] input") as HTMLElement).click(); });
    await esperar();
    await act(async () => { $("[data-motivo-urgencia='m1']")!.click(); });
    await esperar();
    await act(async () => { $("[data-urgencia-opcao='URGENTE'] [data-dica]")!.click(); });
    await esperar();
    expect($("[data-motivo-urgencia='m1']")!.getAttribute("aria-pressed")).toBe("true");
  });
});
