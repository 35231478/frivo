// @vitest-environment happy-dom
/** CANCELAR A VENDA pela tela: tudo que impede aparece ao abrir, com atalho; sem impedimento, o botão cancela */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let ve: string[] = [];
vi.mock("@/components/providers/permissoes-provider", () => ({ usePermissoes: () => ({ pode: (m: string) => ve.includes(m) }) }));

let root: Root, caixa: HTMLDivElement, impacto: unknown, pedidos: string[];
const cancelado = vi.fn();
beforeEach(() => {
  ve = ["financeiro", "ordens"]; pedidos = []; cancelado.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, i: RequestInit = {}) => {
    pedidos.push(`${i.method ?? "GET"} ${url}`);
    return new Response(JSON.stringify(url.endsWith("/impacto") ? impacto : { ok: true }), { status: 200 });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });
async function abrir(aprovado = true) {
  const { CancelarOrcamento } = await import("@/components/orcamento/cancelar-orcamento");
  caixa = document.body.appendChild(document.createElement("div")); root = createRoot(caixa);
  await act(async () => { root.render(createElement(CancelarOrcamento, { id: "o1", codigo: "ORC-1", venda: true, aprovado, aberto: true, onFechar: () => {}, onCancelado: cancelado })); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
}
const $ = (s: string) => document.body.querySelector(s) as HTMLElement | null;

describe("janela de cancelar a venda", () => {
  it("lista os impedimentos com atalho, sem botão de cancelar; sem permissão no Financeiro, sem o atalho", async () => {
    impacto = { bloqueio: "Este orçamento já foi faturado.", avisos: [], obstaculos: [
      { texto: "Fatura 21 em aberto", acao: "Abrir a fatura", href: "/financeiro/faturas/f1", modulo: "financeiro" }, { texto: "OS 90 vinculada", acao: "Abrir a OS", href: "/ordens/os1", modulo: "ordens" },
    ] };
    ve = ["ordens"];
    await abrir();
    expect($("[data-obstaculos]")!.textContent).toMatch(/1\. Fatura 21 em aberto.*2\. OS 90 vinculada/);
    expect([...document.body.querySelectorAll("[data-obstaculos] a")].map((a) => a.getAttribute("href"))).toEqual(["/ordens/os1"]);
    expect($("[data-confirmar-cancelar]")).toBeNull();
  });
  it("bloqueio sem lista (contrato, obra) mostra o motivo", async () => {
    impacto = { bloqueio: "Cancele a obra antes.", avisos: [], obstaculos: [] };
    await abrir();
    expect($("[data-bloqueio]")!.textContent).toContain("Cancele a obra antes.");
  });
  it("livre: diz que volta sem a aprovação e cancela", async () => {
    impacto = { bloqueio: null, avisos: ["A previsão CR-1 é cancelada junto."], obstaculos: [] };
    await abrir();
    expect($("[data-janela-cancelar]")!.textContent).toMatch(/em rascunho, sem a aprovação.*CR-1/);
    await act(async () => { $("[data-confirmar-cancelar]")!.click(); await new Promise((r) => setTimeout(r, 30)); });
    expect(pedidos).toContain("DELETE /api/orcamentos/o1");
    expect(cancelado).toHaveBeenCalledOnce();
  });
});
