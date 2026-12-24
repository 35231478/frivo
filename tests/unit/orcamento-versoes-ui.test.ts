// @vitest-environment happy-dom
/** As versões na aba Histórico: guardar, restaurar (com o motivo do preço de tabela) e comparar duas lado a lado */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh, replace: () => {}, back: () => {} }), usePathname: () => "/orcamentos/o1", useSearchParams: () => new URLSearchParams(),
}));
const avisos = vi.hoisted(() => ({ confirmar: vi.fn(async () => true), toast: vi.fn() }));
vi.mock("@/components/ui/avisos", async (orig) => ({ ...(await orig<object>()), ...avisos }));

const linha = (descricao: string, q: number, v: number) => ({ tipo: "PRODUTO", catalogoId: null, descricao, quantidade: q, valorUnitario: v, valorTotal: q * v, observacao: null, grupo: null });
const VERSOES = { rascunho: true, versoes: [
  { id: "v2", numero: 2, nome: "Enviada em 10/12/2026", totalGeral: 3600, criadoEm: "2026-12-10T12:00:00Z", criadoPor: null },
  { id: "v1", numero: 1, nome: "Com cassete", totalGeral: 5000, criadoEm: "2026-12-09T12:00:00Z", criadoPor: "Ana" },
] };
const COMPARACAO = {
  pares: [
    { situacao: "MUDOU", de: linha("Split 12.000", 2, 1800), para: linha("Split 12.000", 2, 1700), mudou: ["valorUnitario", "valorTotal"] },
    { situacao: "IGUAL", de: linha("Suporte", 2, 60), para: linha("Suporte", 2, 60), mudou: [] },
    { situacao: "SAIU", de: linha("Dreno", 1, 90), para: null, mudou: [] },
  ],
  resumo: [{ rotulo: "Produtos", de: 3810, para: 3520 }], totalDe: 3810, totalPara: 3520, diferencas: 2,
};

let root: Root, caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
let chamadas: { url: string; metodo: string; corpo: any }[];
const $ = (s: string) => document.querySelector<HTMLElement>(s);
const $$ = (s: string) => [...document.querySelectorAll<HTMLElement>(s)];
const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const clicar = async (e: HTMLElement | null) => { expect(e).toBeTruthy(); await act(async () => { e!.click(); }); await esperar(); };
const digitar = (s: string, v: string) => act(async () => {
  const e = $(s) as HTMLInputElement;
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), "value")!.set!.call(e, v);
  e.dispatchEvent(new Event(e.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
});
const montar = async (podeEditar = true) => {
  const { VersoesDoOrcamento } = await import("@/components/orcamento/versoes-do-orcamento");
  await act(async () => { root.render(createElement(VersoesDoOrcamento, { orcamentoId: "o1", podeEditar })); });
  await esperar();
};

beforeEach(() => {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  chamadas = []; refresh.mockClear(); avisos.toast.mockClear();
  respostas = { "GET /versoes": { status: 200, corpo: VERSOES }, "GET /comparar": { status: 200, corpo: COMPARACAO } };
  vi.stubGlobal("fetch", vi.fn(async (url: string, o: any = {}) => {
    const metodo = o.method ?? "GET";
    chamadas.push({ url, metodo, corpo: o.body ? JSON.parse(o.body) : null });
    const r = respostas[`${metodo} ${url.includes("/comparar") ? "/comparar" : url.replace("/api/orcamentos/o1", "")}`] ?? { status: 200, corpo: { ok: true } };
    return new Response(JSON.stringify(r.corpo), { status: r.status });
  }));
});
afterEach(async () => { await act(async () => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

describe("versões do orçamento, na aba Histórico", () => {
  it("guarda com nome e restaura com confirmação, pela rota sem a IA", async () => {
    await montar();
    expect($$("[data-versao]").map((v) => v.dataset.versao)).toEqual(["2", "1"]);
    await clicar($("[data-guardar-versao]"));
    await digitar("[data-nome-versao]", "Sem elétrica");
    await act(async () => { $("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    await esperar();
    expect(chamadas).toContainEqual({ url: "/api/orcamentos/o1/versoes", metodo: "POST", corpo: { nome: "Sem elétrica" } });
    await clicar($("[data-versao='1'] [data-restaurar-versao]"));
    expect(avisos.confirmar).toHaveBeenCalled();
    expect(chamadas).toContainEqual({ url: "/api/orcamentos/o1/versoes/v1", metodo: "POST", corpo: {} });
    expect(refresh).toHaveBeenCalled();
    expect(chamadas.some((c) => c.url.includes("/ia/"))).toBe(false);
  });

  it("preço da tabela do cliente: pede o motivo e manda junto", async () => {
    respostas["POST /versoes/v1"] = { status: 409, corpo: { erro: "Preço da tabela do cliente.", precoTabela: true } };
    await montar();
    await clicar($("[data-versao='1'] [data-restaurar-versao]"));
    expect($("[data-erro-versoes]")!.textContent).toBe("Preço da tabela do cliente.");
    await digitar("[data-motivo-versao]", "Acordo com o cliente");
    respostas["POST /versoes/v1"] = { status: 200, corpo: { ok: true } };
    await act(async () => { $("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    await esperar();
    expect(chamadas).toContainEqual({ url: "/api/orcamentos/o1/versoes/v1", metodo: "POST", corpo: { motivoPrecoTabela: "Acordo com o cliente" } });
    expect($("[data-motivo-versao]")).toBeNull();
  });

  it("compara com a versão atual: só o que mudou, e os iguais quando pedidos", async () => {
    await montar();
    await clicar($("[data-versao='2'] [data-comparar-versao]"));
    expect(chamadas.at(-1)!.url).toBe("/api/orcamentos/o1/versoes/comparar?de=v2&para=atual");
    expect($$("[data-par]").map((p) => p.dataset.par)).toEqual(["MUDOU", "SAIU"]);
    expect($("[data-par='SAIU'] [data-lado='para']")!.textContent).toContain("—");
    expect($("[data-total-diferenca]")!.textContent!.replace(/\s/g, " ")).toBe("Diferença no total: −R$ 290,00");
    await clicar($("[data-comparar-todas]"));
    expect($$("[data-par]")).toHaveLength(3);
    await digitar("[data-comparar='para']", "v1"); await esperar();
    expect(chamadas.at(-1)!.url).toBe("/api/orcamentos/o1/versoes/comparar?de=v2&para=v1");
  });

  it("quem só vê compara, mas não guarda nem restaura; fora do rascunho não restaura", async () => {
    await montar(false);
    expect($("[data-guardar-versao]")).toBeNull(); expect($("[data-restaurar-versao]")).toBeNull(); expect($$("[data-comparar-versao]")).toHaveLength(2);
    await act(async () => root.unmount()); root = createRoot(caixa);
    respostas["GET /versoes"] = { status: 200, corpo: { ...VERSOES, rascunho: false } };
    await montar(true);
    expect($("[data-guardar-versao]")).toBeTruthy(); expect($("[data-restaurar-versao]")).toBeNull();
  });
});
