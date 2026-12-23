// @vitest-environment happy-dom
/**
 * Conciliação PR5 — a permissão "Financeiro › Conciliar extrato" na tela (DOM de verdade) e as regras puras:
 *  - a ação existe no módulo Financeiro, no catálogo de módulos e no perfil Financeiro de fábrica; o texto da matriz;
 *  - podeConciliar pede as duas (fluxo de caixa e conciliar); o administrador pode;
 *  - só com o fluxo de caixa: a aba Conciliações pendentes mostra o aviso de só ver, e Conciliar, Arquivar,
 *    Pesquisar outro, Conciliar/Arquivar em lote e Importar ficam apagados com a explicação; clicar não chama nada;
 *  - sem extrato importado, sem o botão Importar e com a explicação;
 *  - com a permissão, a tela de sempre.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ACOES_LABEL, MODULOS, PRESETS, permissoesTotais, permissoesVazias, type Permissoes } from "@/lib/permissoes";
import { SEM_PERMISSAO_CONCILIAR, SO_VER_CONCILIACAO, podeConciliar } from "@/lib/financeiro/conciliacao-permissao";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ busca: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: () => {} }),
  usePathname: () => "/financeiro/contas-financeiras/c1", useSearchParams: () => new URLSearchParams(nav.busca),
}));
const avisos = vi.hoisted(() => ({ toast: vi.fn(), confirmar: vi.fn(async (_o: unknown) => true) }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast, confirmar: avisos.confirmar }));

const perms = (conciliar: boolean): Permissoes => {
  const p = permissoesTotais();
  p.financeiro.conciliar = conciliar;
  return p;
};

describe("regras puras da permissão Conciliar extrato", () => {
  it("a ação no módulo Financeiro (depois do fluxo de caixa), o texto da matriz e o perfil Financeiro de fábrica", async () => {
    const fin = MODULOS.find((m) => m.id === "financeiro")!;
    expect(fin.acoes).toContain("conciliar");
    expect(fin.acoes.indexOf("conciliar")).toBe(fin.acoes.indexOf("fluxoCaixa") + 1);
    expect(ACOES_LABEL.conciliar).toBe("Conciliar extrato");
    expect(PRESETS.FINANCEIRO.financeiro.conciliar).toBe(true);
    expect(PRESETS.FINANCEIRO.financeiro.fluxoCaixa).toBe(true);
    const { MODULOS_CATALOGO } = await import("@/lib/modulos/catalogo");
    const modFin = MODULOS_CATALOGO.find((m) => m.permissoes?.some(([mod, a]) => mod === "financeiro" && a === "fluxoCaixa"));
    expect(modFin?.permissoes).toContainEqual(["financeiro", "conciliar"]);
  });

  it("podeConciliar: as duas juntas; o administrador pode; o perfil vazio não", () => {
    expect(podeConciliar(perms(true), "OPERADOR")).toBe(true);
    expect(podeConciliar(perms(false), "OPERADOR")).toBe(false);
    const semFluxo = perms(true); semFluxo.financeiro.fluxoCaixa = false;
    expect(podeConciliar(semFluxo, "OPERADOR")).toBe(false);
    expect(podeConciliar(permissoesVazias(), "OPERADOR")).toBe(false);
    expect(podeConciliar(permissoesVazias(), "ADMIN")).toBe(true);
    expect(SEM_PERMISSAO_CONCILIAR).toContain("Financeiro › Conciliar extrato");
  });
});

let root: Root;
let caixa: HTMLDivElement;
const posts: string[] = [];
let AbaPendentes: typeof import("@/components/financeiro/conciliacao/aba-pendentes").AbaPendentes;
let JanelasConciliacao: typeof import("@/components/financeiro/conciliacao/janelas").JanelasConciliacao;
let PermissoesProvider: typeof import("@/components/providers/permissoes-provider").PermissoesProvider;

beforeAll(async () => {
  await import("@/components/ui/avisos");
  ({ AbaPendentes } = await import("@/components/financeiro/conciliacao/aba-pendentes"));
  ({ JanelasConciliacao } = await import("@/components/financeiro/conciliacao/janelas"));
  ({ PermissoesProvider } = await import("@/components/providers/permissoes-provider"));
}, 120_000);
beforeEach(() => {
  posts.length = 0;
  nav.busca = "";
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    if (String(init.method ?? "GET") !== "GET") posts.push(String(url));
    return new Response(JSON.stringify(String(url).includes("/api/cadastros/") ? [] : { ok: true }), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

const esperar = async () => { for (let i = 0; i < 4; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const CONTA = { id: "c1", nome: "Itaú", tipo: "CORRENTE", ativo: true };
const PARES = [
  { linha: { id: "i1", dia: "2026-12-05", valor: 100, descricao: "PIX JOAO", documento: null },
    par: { chave: "cr:c1", origem: "RECEBER_ABERTA" as const, tipo: "ENTRADA" as const, dia: "2026-12-05", valor: 100, descricao: "Serviço R-1", nome: "João", numero: "R-1", href: "/x", contaBancariaId: "c1" } },
];
async function montar(conciliar: boolean, importou = true) {
  const aba = createElement(AbaPendentes, {
    conta: CONTA, pares: importou ? PARES : [], resumo: { todos: importou ? 1 : 0, recebimentos: importou ? 1 : 0, pagamentos: 0 },
    aviso: null, importou, hoje: "2026-12-10", contas: [CONTA],
  });
  const janelas = createElement(JanelasConciliacao, { conta: CONTA, mes: "2026-12", preferencias: { exata: true, aproximada: true, conciliarExata: false, conciliarAproximada: false }, children: aba as ReactNode });
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: perms(conciliar), children: janelas })); });
  await esperar();
}

describe("aba Conciliações pendentes sem a permissão Conciliar extrato", () => {
  it("o aviso de só ver; Conciliar, Arquivar e Pesquisar outro apagados com a explicação; clicar não grava", async () => {
    await montar(false);
    expect($("[data-so-ver-conciliacao]")!.textContent).toBe(SO_VER_CONCILIACAO);
    const conciliar = $<HTMLButtonElement>("[data-par=i1] [data-conciliar]")!;
    const arquivar = $<HTMLButtonElement>("[data-par=i1] [data-arquivar]")!;
    expect(conciliar.disabled).toBe(true);
    expect(conciliar.title).toBe(SEM_PERMISSAO_CONCILIAR);
    expect(arquivar.disabled).toBe(true);
    expect($<HTMLButtonElement>("[data-buscar-outro]")!.disabled).toBe(true);
    await act(async () => { conciliar.click(); arquivar.click(); });
    await esperar();
    expect(posts).toEqual([]);
  });

  it("em lote: marcar ainda dá, mas Conciliar e Arquivar ficam apagados", async () => {
    await montar(false);
    await act(async () => { $<HTMLInputElement>("[data-selecionar=i1]")!.click(); });
    expect($<HTMLButtonElement>("[data-lote-conciliar]")!.disabled).toBe(true);
    expect($<HTMLButtonElement>("[data-lote-arquivar]")!.disabled).toBe(true);
    expect($<HTMLButtonElement>("[data-lote-arquivar]")!.title).toBe(SEM_PERMISSAO_CONCILIAR);
  });

  it("sem extrato importado: sem o botão Importar e com a explicação", async () => {
    await montar(false, false);
    expect($("[data-importar-vazio]")).toBeNull();
    expect($("[data-so-ver-conciliacao]")!.textContent).toBe(SEM_PERMISSAO_CONCILIAR);
  });

  it("a janela Importar extrato (?importar=1): Importar apagado com a explicação", async () => {
    nav.busca = "importar=1";
    await montar(false);
    const importar = $<HTMLButtonElement>("[data-importar]")!;
    expect(importar.disabled).toBe(true);
    expect(importar.title).toBe(SEM_PERMISSAO_CONCILIAR);
  });
});

describe("aba Conciliações pendentes com a permissão", () => {
  it("a tela de sempre: sem aviso, Conciliar e Arquivar acesos, Importar no vazio e na janela", async () => {
    await montar(true);
    expect($("[data-so-ver-conciliacao]")).toBeNull();
    expect($<HTMLButtonElement>("[data-par=i1] [data-conciliar]")!.disabled).toBe(false);
    expect($<HTMLButtonElement>("[data-par=i1] [data-arquivar]")!.disabled).toBe(false);
    await act(async () => root.unmount());
    root = createRoot(caixa);
    await montar(true, false);
    expect($("[data-importar-vazio]")).not.toBeNull();
    await act(async () => root.unmount());
    root = createRoot(caixa);
    nav.busca = "importar=1";
    await montar(true);
    expect($<HTMLButtonElement>("[data-importar]")!.title).toBe("");
  });
});
