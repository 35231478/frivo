// @vitest-environment happy-dom
/**
 * R14 — o botão "Confirmar recebimento" do link do relatório, num DOM de verdade: o toque abre o MESMO formulário do
 * aceite da OS; confirmar chama a rota pública do aceite com o nome e recarrega a página; não sai na impressão. A página
 * só monta o botão quando há confirmação pendente (a regra está em relatorio-confirmar-recebimento-pg).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: nav.refresh, push: vi.fn(), replace: vi.fn() }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams() }));

let caixa: HTMLDivElement;
let root: Root;
let chamadas: { url: string; corpo: any }[];
const $ = <T extends Element = HTMLElement>(sel: string) => caixa.querySelector(sel) as T | null;
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

beforeEach(() => {
  chamadas = [];
  nav.refresh.mockReset();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    chamadas.push({ url, corpo: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

async function montar(pedirAvaliacao = false) {
  const { ConfirmarRecebimento } = await import("@/components/relatorio/confirmar-recebimento");
  await act(async () => root.render(createElement(ConfirmarRecebimento, { token: "tok-1", rotulo: "OS-4477, concluída em 05/12/2026", pedirAvaliacao })));
}

describe("R14: Confirmar recebimento no link do relatório", () => {
  it("começa como um botão; o toque abre o formulário do aceite; confirmar grava pela rota do aceite e recarrega", async () => {
    await montar();
    expect($("[data-confirmar-recebimento]")!.getAttribute("data-confirmar-recebimento")).toBe("BOTAO");
    expect($("[data-confirmar-recebimento]")!.className).toContain("print-hide");
    expect(txt($("[data-botao-confirmar-recebimento]"))).toBe("Confirmar recebimento");
    expect($("[data-aceite-publico]")).toBeNull();

    await act(async () => { $<HTMLButtonElement>("[data-botao-confirmar-recebimento]")!.click(); });
    expect($("[data-aceite-publico]")).not.toBeNull();
    expect(txt($("[data-aceite-rotulo]"))).toContain("OS-4477, concluída em 05/12/2026");

    const nome = $<HTMLInputElement>('input[aria-label="Nome completo"]')!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      set.call(nome, "Paula Souza");
      nome.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const confirmar = [...caixa.querySelectorAll("button")].find((b) => /Confirmo o recebimento/.test(b.textContent ?? ""))!;
    await act(async () => { confirmar.click(); });
    expect(chamadas).toEqual([{ url: "/api/publico/aceites/tok-1/confirmar", corpo: { nome: "Paula Souza", ressalva: null } }]);
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("a página do relatório da atividade monta o botão só com a confirmação pendente", () => {
    const pagina = readFileSync(path.resolve(__dirname, "../../app/(publico)/relatorio/atividade/[id]/page.tsx"), "utf8");
    expect(pagina).toContain("confirmacaoNoRelatorio(os.id, dados.atividade.empresaId)");
    expect(pagina).toContain("{confirmacao && <div className="print:hidden"><ConfirmarRecebimento {...confirmacao} />}");
  });

  it("relatório único (c): o link da atividade leva ao da OS, que também monta o botão (e a entrada do portal)", () => {
    const pagina = readFileSync(path.resolve(__dirname, "../../app/(publico)/relatorio/os/[token]/page.tsx"), "utf8");
    expect(pagina).toContain("confirmacaoNoRelatorio(r.osId, r.empresaId)");
    expect(pagina).toContain("{confirmacao && <div className="print:hidden"><ConfirmarRecebimento {...confirmacao} />}");
    expect(pagina).toContain("peloPortal ? null : entradaDoPortalNoLink(r.osId, r.empresaId)");
  });
});
