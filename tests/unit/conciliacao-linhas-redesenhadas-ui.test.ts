// @vitest-environment happy-dom
/**
 * Conciliação com muitas linhas: conciliar uma ou escrever numa redesenha só ela. Com uma lista nova a cada desenho,
 * todas as linhas eram refeitas e a conciliada demorava a sair da tela.
 */
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { act, createElement, memo, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const desenhos = vi.hoisted(() => ({ por: {} as Record<string, number> }));
vi.mock("next/navigation", () => {
  const router = { push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} };
  return { useRouter: () => router, usePathname: () => "/financeiro/contas-financeiras/c1", useSearchParams: () => new URLSearchParams("") };
});
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: vi.fn(), confirmar: vi.fn(async () => true) }));
vi.mock("@/components/financeiro/conciliacao/par-conciliacao", async (original) => {
  const m = await original<typeof import("@/components/financeiro/conciliacao/par-conciliacao")>();
  return { ...m, ParConciliacao: memo((p: any) => { desenhos.por[p.linha.id] = (desenhos.por[p.linha.id] ?? 0) + 1; return createElement(m.ParConciliacao, p); }) };
});

let root: Root;
let caixa: HTMLDivElement;
let Aba: typeof import("@/components/financeiro/conciliacao/aba-pendentes").AbaPendentes;
let Janelas: typeof import("@/components/financeiro/conciliacao/janelas").JanelasConciliacao;
let Permissoes: typeof import("@/components/providers/permissoes-provider").PermissoesProvider;
beforeAll(async () => {
  ({ AbaPendentes: Aba } = await import("@/components/financeiro/conciliacao/aba-pendentes"));
  ({ JanelasConciliacao: Janelas } = await import("@/components/financeiro/conciliacao/janelas"));
  ({ PermissoesProvider: Permissoes } = await import("@/components/providers/permissoes-provider"));
}, 120_000);

const esperar = async () => { for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const CONTA = { id: "c1", nome: "Inter", tipo: "CORRENTE", ativo: true };
const pares = ["i1", "i2", "i3"].map((id, i) => ({
  linha: { id, dia: "2026-12-05", valor: 100 + i, descricao: `PIX ${id}`, documento: null },
  par: id === "i3" ? null : { chave: `cr:${id}`, origem: "RECEBER_ABERTA", tipo: "ENTRADA", dia: "2026-12-05", valor: 100 + i, descricao: "Serviço", nome: "Cliente", numero: id, href: "/x", contaBancariaId: "c1" },
}));

beforeEach(async () => {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(/cadastros|categorias/.test(String(url)) ? [] : { ok: true }), { status: 200, headers: { "Content-Type": "application/json" } })));
  caixa = document.body.appendChild(document.createElement("div"));
  root = createRoot(caixa);
  const aba = createElement(Aba, {
    conta: CONTA, pares, resumo: { todos: 3, recebimentos: 3, pagamentos: 0 }, sugestoes: {}, aviso: null, importou: true, hoje: "2026-12-10",
    contas: [CONTA, { ...CONTA, id: "c2", nome: "Caixinha" }],
  } as any);
  const janelas = createElement(Janelas, { conta: CONTA, mes: "2026-12", preferencias: { exata: true, aproximada: true, conciliarExata: false, conciliarAproximada: false }, children: aba as ReactNode } as any);
  await act(async () => { root.render(createElement(Permissoes, { role: "ADMIN", permissoes: permissoesTotais(), children: janelas })); });
  await esperar();
  desenhos.por = {};
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

it("conciliar uma linha: ela sai e as outras não são redesenhadas", async () => {
  await act(async () => { caixa.querySelector<HTMLButtonElement>("[data-par=i1] [data-conciliar]")!.click(); });
  await esperar();
  expect(caixa.querySelector("[data-par=i1]")).toBeNull();
  expect(caixa.querySelectorAll("[data-par]").length).toBe(2);
  expect(desenhos.por).toEqual({});
});

it("escrever numa linha redesenha só ela", async () => {
  await act(async () => {
    const el = caixa.querySelector<HTMLInputElement>("[data-par=i3] [data-campo-conc=descricao]")!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, "Visita"); el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await esperar();
  expect(Object.keys(desenhos.por)).toEqual(["i3"]);
});
