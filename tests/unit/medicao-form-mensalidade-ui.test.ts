// @vitest-environment happy-dom
/**
 * QA-40: a Nova medição, Mensal fixo com contrato vinculado, já traz a mensalidade do contrato na competência
 * (/api/medicoes/mensalidade) — a linha some quando o tipo deixa de ser Mensal fixo, e a tela avisa quando o mês
 * já tem medição. Num DOM de verdade; dados fictícios.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), back: vi.fn() }), usePathname: () => "/financeiro/medicoes/nova", useSearchParams: () => new URLSearchParams() }));

let root: Root; let caixa: HTMLDivElement;
let pedidos: string[];
let mensalidade: unknown;

beforeEach(() => {
  pedidos = [];
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL) => {
    const url = String(entrada);
    pedidos.push(url);
    const corpo = url.startsWith("/api/medicoes/mensalidade") ? mensalidade : url.startsWith("/api/contratos") ? [{ id: "ct45", numero: "CT-45", clienteId: "c1", status: "ATIVO" }] : {};
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

const esperar = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise((r) => setTimeout(r, 2)); }); };
const descricoes = () => [...caixa.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")].map((i) => i.value).filter((v) => v.startsWith("Contrato "));
const escolher = async (el: Element | null, valor: string) => {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
};

async function montar() {
  const [{ MedicaoForm }, { PermissoesProvider }] = await Promise.all([import("@/components/medicao/medicao-form"), import("@/components/providers/permissoes-provider")]);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(), children: createElement(MedicaoForm, {
      mode: "novo", clientes: [{ id: "c1", nome: "Colégio Horizonte (fictício)", nomeFantasia: null }], catalogoServicos: [], catalogoProdutos: [],
      inicial: { clienteId: "c1", contratoId: "ct45", tipo: "MENSAL_FIXO", mes: 12, ano: 2026, descontoValor: 0, descontoPercent: 0, servicos: [], produtos: [] },
    }) }));
  });
  await esperar();
}

describe("Nova medição: a mensalidade do contrato vinculado", () => {
  it("Mensal fixo + contrato: a linha da mensalidade vem do contrato; trocar o tipo tira a linha", async () => {
    mensalidade = { linha: { descricao: "Contrato CT-45 — mensalidade", valor: 1500, servicoId: null }, jaCobrado: null };
    await montar();
    expect(pedidos).toContain("/api/medicoes/mensalidade?contratoId=ct45&ano=2026&mes=12");
    expect(descricoes()).toEqual(["Contrato CT-45 — mensalidade"]);
    expect(caixa.textContent).toMatch(/R\$\s1\.500,00/);
    expect(caixa.querySelector("[data-competencia-ja-cobrada]")).toBeNull();
    const tipo = [...caixa.querySelectorAll("select")].find((s) => [...s.options].some((o) => o.value === "ADICIONAL"))!;
    await escolher(tipo, "ADICIONAL");
    expect(descricoes()).toEqual([]);
    await escolher(tipo, "MENSAL_FIXO");
    expect(descricoes()).toEqual(["Contrato CT-45 — mensalidade"]);
  });
  it("o mês do contrato já está numa medição: avisa com o link", async () => {
    mensalidade = { linha: { descricao: "Contrato CT-45 — mensalidade", valor: 1500, servicoId: null }, jaCobrado: { tipo: "medicao", id: "med2", numero: "MED-2" } };
    await montar();
    const aviso = caixa.querySelector("[data-competencia-ja-cobrada]")!;
    expect(aviso.textContent).toContain("Este mês do contrato já está na medição MED-2.");
    expect(aviso.querySelector("a")!.getAttribute("href")).toBe("/financeiro/medicoes/med2");
  });
  it("o mês do contrato já foi cobrado numa conta lançada sem medição: avisa com o link da conta (QA-32)", async () => {
    mensalidade = { linha: { descricao: "Contrato CT-45 — mensalidade", valor: 1500, servicoId: null }, jaCobrado: { tipo: "conta", id: "cr939", numero: "CR-939" } };
    await montar();
    const aviso = caixa.querySelector("[data-competencia-ja-cobrada]")!;
    expect(aviso.textContent).toContain("Este mês do contrato já foi cobrado na conta CR-939.");
    expect(aviso.querySelector("a")!.getAttribute("href")).toBe("/financeiro/contas-receber?conta=cr939");
  });
});
