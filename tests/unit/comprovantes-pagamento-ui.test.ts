// @vitest-environment happy-dom
/** Importar › Comprovantes de pagamento (PDF): a janela com a conta de cada página, a escolha, os juros e o Confirmar */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: nav.refresh }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/financeiro/campo-conta-bancaria", () => ({ CampoContaBancaria: () => null }));

const conta = (id: string, fornecedor: string, saldo: number, pagamento: unknown = null) => ({ id, numero: id.toUpperCase(), fornecedor, documento: null, descricao: "", saldo, vencimento: "2026-11-10", linhaDigitavel: null, codigoBarras: null, contaBancariaId: "cb1", pagamento });
const LEITURA = {
  paginas: [
    { pagina: 1, valor: 1020.33, data: "2026-11-11", situacao: "achada", contaId: "a", opcoes: [] },
    { pagina: 2, valor: 50, data: null, situacao: "escolher", contaId: null, opcoes: ["b", "c"] },
    { pagina: 3, valor: 700, data: null, situacao: "agendado", contaId: null, opcoes: [] },
  ],
  contas: [conta("a", "Refrigeração Polar", 1000), conta("b", "Tubos do Sul", 50), conta("c", "Gás Exemplo", 0, { id: "p", valor: 50, data: "2026-11-09" })],
};
let root: Root, caixa: HTMLElement, pedidos: FormData[], resposta: unknown;
const fechar = vi.fn();
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T | null;
const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
beforeEach(async () => {
  nav.refresh.mockClear(); fechar.mockClear(); pedidos = []; resposta = { feitas: [{ pagina: 1 }], ignoradas: [] };
  vi.stubGlobal("fetch", vi.fn(async (_u: string, o: RequestInit) => { const f = o.body as FormData; pedidos.push(f); return Response.json(f.has("itens") ? resposta : LEITURA); }));
  const { ImportarComprovantes } = await import("@/components/financeiro/importar-comprovantes");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(ImportarComprovantes, { arquivo: new File(["%PDF-"], "c.pdf", { type: "application/pdf" }), onFechar: fechar })); });
  await esperar();
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

it("a achada já vem pronta, com os juros à vista; a que falta fica para escolher; o agendamento não paga", async () => {
  expect($("[data-pagina-comprovante='1']")!.textContent).toContain("Refrigeração Polar");
  expect($("[data-pagina-comprovante='1'] [data-diferenca-comprovante]")!.textContent!.replace(/\s/g, " ")).toBe("R$ 20,33 de juros ou multa");
  expect($("[data-pagina-comprovante='3']")!.textContent).toContain("Agendamento, sem pagamento ainda");
  expect($("[data-pagina-comprovante='3'] input")).toBeNull();
  await act(async () => { $("[data-confirmar-comprovantes]")!.click(); }); await esperar();
  expect(JSON.parse(String(pedidos[1].get("itens")))).toEqual([{ pagina: 1, contaId: "a", valor: 1020.33, data: "2026-11-11" }]);
  expect(nav.refresh).toHaveBeenCalled();
  expect(fechar).toHaveBeenCalled();
});

it("escolher a conta: sem a data, o Confirmar espera; a já paga usa o pagamento dela; a recusada fica com o motivo", async () => {
  const escolher = (v: string) => act(async () => { const s = $<HTMLSelectElement>("[data-pagina-comprovante='2'] select")!; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(s, v); s.dispatchEvent(new Event("change", { bubbles: true })); });
  await escolher("b");
  expect($<HTMLButtonElement>("[data-confirmar-comprovantes]")!.disabled).toBe(true);
  await escolher("c");
  expect($<HTMLButtonElement>("[data-confirmar-comprovantes]")!.disabled).toBe(false);
  resposta = { feitas: [{ pagina: 1 }], ignoradas: [{ pagina: 2, motivo: "Esta conta já está paga e com comprovante." }] };
  await act(async () => { $("[data-confirmar-comprovantes]")!.click(); }); await esperar();
  expect(JSON.parse(String(pedidos[1].get("itens")))[1]).toEqual({ pagina: 2, contaId: "c", valor: 50, data: "2026-11-09" });
  expect($("[data-resultado-comprovantes]")!.textContent).toContain("Página 2: Esta conta já está paga e com comprovante.");
  expect(fechar).not.toHaveBeenCalled();
});
