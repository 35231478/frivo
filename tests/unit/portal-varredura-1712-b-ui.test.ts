// @vitest-environment happy-dom
/**
 * VARREDURA DO PORTAL 17/12, grupo B (docs/varredura/portal-cliente-17-12.md), as faturas:
 *  - PC2-03: aprovada a fatura no portal, a confirmação aparece no lugar do quadro (antes, o bloco sumia sem aviso).
 *    A página pública da medição segue com o refresh, que mostra a medição aprovada pelo servidor;
 *  - PC2-04: no quadro de confirmar, o título e "Cancelar" ficam separados (no celular viravam "aprovaçãoCancelar");
 *  - PC2-05: no Início, a fatura para aprovar não diz mais "Medição para aprovar";
 *  - PC2-06: o título da aba da tela Faturas é "Faturas".
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ ...nav, replace: vi.fn(), back: vi.fn() }), usePathname: () => "/portal/financeiro", useSearchParams: () => new URLSearchParams() }));
// O happy-dom não desenha canvas: o quadro falso diz que há assinatura e devolve uma imagem
vi.mock("react-signature-canvas", async () => {
  const React = await import("react");
  return {
    default: React.forwardRef((p: any, ref: any) => {
      React.useImperativeHandle(ref, () => ({ isEmpty: () => false, clear: () => {}, getCanvas: () => ({ toDataURL: () => "data:image/png;base64,QUJD" }), toData: () => [], fromData: () => {} }));
      return React.createElement("canvas", { ...p.canvasProps });
    }),
  };
});

let root: Root | undefined; let caixa: HTMLDivElement;
const esperar = async (n = 4) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 5)); }); };
const $ = (sel: string) => caixa.querySelector(sel) as HTMLElement | null;
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
afterEach(async () => { await act(async () => root?.unmount()); root = undefined; caixa?.remove(); vi.unstubAllGlobals(); nav.refresh.mockClear(); });
async function digitar(el: HTMLInputElement, valor: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => { set.call(el, valor); el.dispatchEvent(new Event("input", { bubbles: true })); });
}
async function aprovar(documento: "fatura" | "medicao", resposta: { status: number; corpo: unknown } = { status: 200, corpo: { ok: true, status: "APROVADA" } }) {
  const pedidos: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => { pedidos.push(url); return new Response(JSON.stringify(resposta.corpo), { status: resposta.status }); }));
  const { AprovacaoMedicao } = await import("@/components/medicao/aprovacao-medicao");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(AprovacaoMedicao, { token: "tok1", documento })); });
  await act(async () => { [...caixa.querySelectorAll("button")].find((b) => /Aprovar/.test(b.textContent ?? ""))!.click(); });
  const [nome, cpf] = [...caixa.querySelectorAll("input")] as HTMLInputElement[];
  await digitar(nome, "Carlos Menezes");
  await digitar(cpf, "52998224725");
  await act(async () => { [...caixa.querySelectorAll("button")].find((b) => txt(b) === "Confirmar aprovação")!.click(); });
  await esperar();
  return pedidos;
}

describe("PC2-03 e PC2-04: aprovar a fatura no portal", () => {
  it("o quadro de confirmar separa o título de \"Cancelar\" (que não encolhe)", async () => {
    const { AprovacaoMedicao } = await import("@/components/medicao/aprovacao-medicao");
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root!.render(createElement(AprovacaoMedicao, { token: "tok1", documento: "fatura" })); });
    await act(async () => { [...caixa.querySelectorAll("button")].find((b) => /Aprovar fatura/.test(b.textContent ?? ""))!.click(); });
    const cancelar = $("[data-cancelar-aprovacao]")!;
    expect(txt(cancelar)).toBe("Cancelar");
    expect(cancelar.className).toContain("shrink-0");
    expect(cancelar.parentElement!.className).toContain("gap-3");
  });

  it("no portal: aprovada, a confirmação aparece na tela e o quadro sai", async () => {
    const pedidos = await aprovar("fatura");
    expect(pedidos).toEqual(["/api/publico/medicoes/tok1/aprovar"]);
    expect([...$("[data-fatura-aprovada]")!.querySelectorAll("p")].map(txt)).toEqual(["Fatura aprovada", "A aprovação foi registrada com o seu nome, CPF e assinatura."]);
    expect($("[data-fatura-aprovada]")!.getAttribute("role")).toBe("status");
    expect(caixa.querySelector("canvas"), "o quadro de assinar sai").toBeNull();
    expect(nav.refresh).not.toHaveBeenCalled();
  });

  it("recusada pelo servidor, o erro aparece e não há confirmação", async () => {
    await aprovar("fatura", { status: 409, corpo: { erro: "Precisa de um ajuste da empresa." } });
    expect($("[data-fatura-aprovada]")).toBeNull();
    expect(caixa.textContent).toContain("Precisa de um ajuste da empresa.");
  });

  it("na página pública da medição continua como antes: busca de novo no servidor", async () => {
    await aprovar("medicao");
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    expect($("[data-fatura-aprovada]")).toBeNull();
  });
});

describe("PC2-05 e PC2-06: os termos das faturas", () => {
  it("Início: a fatura para aprovar não diz \"Medição\"", async () => {
    const { itensAguardando } = await import("@/lib/portal/inicio");
    const base = { verValores: true, orcamentos: [], faturasAbertas: [], confirmar: [], pedidosSemCompra: 0, contratosVencendo: [] };
    const [quemAprova] = itensAguardando({ ...base, faturasAprovar: [{ id: "m1", mes: 11, ano: 2026, valor: 4200 }], podeAprovarFaturas: true });
    expect(quemAprova).toMatchObject({ principal: "Fatura de novembro/2026", apoio: ["Aguardando a sua aprovação"], acao: "Aprovar" });
    const [quemVe] = itensAguardando({ ...base, faturasAprovar: [{ id: "m1", mes: 11, ano: 2026, valor: 4200 }], podeAprovarFaturas: false });
    expect(quemVe).toMatchObject({ apoio: ["Aguardando aprovação"], acao: "Ver" });
    expect(JSON.stringify([quemAprova, quemVe])).not.toMatch(/medi[çc][ãa]o/i);
  });

  it("a aba da tela Faturas se chama Faturas", () => {
    const fonte = readFileSync(path.resolve(__dirname, "../../app/(portal)/portal/(protegido)/financeiro/page.tsx"), "utf8");
    expect(fonte).toContain('title: "Portal — Faturas"');
  });
});
