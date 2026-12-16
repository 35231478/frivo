// @vitest-environment happy-dom
/**
 * Varredura do Operacional (16/12): a ART encerrada à mão travava (sem Editar, Excluir nem voltar). Agora a gaveta
 * oferece "Reabrir ART" e "Excluir" (a rota recusa a que está em uso). A renovada (substituída) segue sem ações.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: () => {}, replace: vi.fn(), back: () => {} }), usePathname: () => "/arts", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/ui/avisos", () => ({ confirmar: vi.fn(async () => true), toast: vi.fn() }));

const ART = (extra: Record<string, unknown> = {}) => ({
  id: "a1", clienteId: "c1", clienteNome: "Cliente (fictício)", numero: "SP-1", tipo: "INDIVIDUAL", responsavelTecnicoId: null, rtNome: null,
  registroRt: null, inicio: "2026-01-01", termino: "2026-12-31", valor: null, observacao: null, arquivoNome: null, encerrada: false, substituidaPor: null,
  situacao: "VIGENTE", dias: 15, itens: [], opcoes: { contratos: [], unidades: [] }, envios: [], pmocs: [], orcamentos: [], anteriores: [], ...extra,
});

let root: Root; let caixa: HTMLDivElement;
let atual: ReturnType<typeof ART>;
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "PUT") { const acao = (init.body as FormData).get("acao"); atual = ART({ encerrada: acao === "encerrar", situacao: acao === "encerrar" ? "ENCERRADA" : "VIGENTE" }); }
    return new Response(JSON.stringify(String(url) === "/api/arts/a1" ? atual : { ok: true }), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };

async function abrir(art: ReturnType<typeof ART>, perms = { podeEditar: true, podeExcluir: true }) {
  atual = art;
  const { GavetaArt } = await import("@/components/arts/gaveta-art");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(GavetaArt, { artId: "a1", onFechar: () => {}, onAlterada: () => {}, clientes: [], rts: [], ...perms })); });
  await esperar();
}
const acaoEnviada = () => vi.mocked(fetch).mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === "PUT").map((c) => ((c[1] as RequestInit).body as FormData).get("acao"));

describe("ART: encerrar e reabrir pela gaveta", () => {
  it("aberta: Excluir e Encerrar; depois de encerrar: Excluir e Reabrir, que volta a ART", async () => {
    await abrir(ART());
    expect($("[data-excluir-art]")).toBeTruthy();
    expect($("[data-reabrir-art]")).toBeNull();
    await clicar($("[data-encerrar-art]"));
    expect($("[data-encerrar-art]")).toBeNull();
    expect($("[data-excluir-art]")).toBeTruthy();
    await clicar($("[data-reabrir-art]"));
    expect(acaoEnviada()).toEqual(["encerrar", "reabrir"]);
    expect($("[data-encerrar-art]")).toBeTruthy();
  });

  it("renovada (substituída por outra): nenhuma das ações", async () => {
    await abrir(ART({ encerrada: true, situacao: "ENCERRADA", substituidaPor: { id: "a2", numero: "SP-2" } }));
    expect($("[data-reabrir-art]")).toBeNull();
    expect($("[data-excluir-art]")).toBeNull();
    expect($("[data-encerrar-art]")).toBeNull();
  });

  it("só com Excluir: encerrada mostra Excluir, sem Reabrir", async () => {
    await abrir(ART({ encerrada: true, situacao: "ENCERRADA" }), { podeEditar: false, podeExcluir: true });
    expect($("[data-excluir-art]")).toBeTruthy();
    expect($("[data-reabrir-art]")).toBeNull();
  });
});
